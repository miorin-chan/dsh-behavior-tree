# 行为树反应控制面产品设计

本文定义 `@miorin/dsh-behavior-tree` 的产品定位、目标体验、安全边界与验收标准。
技术接口、DSH `0.3.0-alpha.1` 宿主接缝与数据模型见[实现规范](docs/IMPLEMENTATION.md)，
其余文档从[项目文档索引](docs/README.md)查阅。

## 要解决的问题

DeepSeek Harness（DSH）现有的内置编排机制几乎全部采用 LLM-first 架构——大模型位于控制环最前端：

- 定时任务（`Schedule`）到点即强制向会话投递 Prompt 唤醒模型，状态未变化时持续空烧 Token。
- 长期目标与计划（`Goal` / `Plan`）缺少 0-Token 机械后置验收骨架，每轮是否真正完工主要依赖模型自报。
- 工具执行与变更追踪（`dsh-tools`、`workspace-changes`、`jobs`）只能由模型醒来后自顶向下调用或在回合末被动展示，
  缺少一层可版本化、同进程的本地反射弧，把高频刺激转为「先检查、能自愈就自愈、处理不了再唤醒模型」。

`EvolvingLMMs-Lab/the-harness`（MIT）以 Growing Behavior Tree 验证了一套精炼的 0-Token 本地反应与守门控制基元。
在遵循「单主脑不变量」（避免 Node.js 宿主与外部 Python 进程围绕行为树热路径高频乒乓 RPC）的前提下，本工作区已通过方案
甲 [`@miorin/dsh-the-harness`](https://github.com/miorin-chan/dsh-the-harness) 承接外部 Python `Session Host` 路线。
`@miorin/dsh-behavior-tree` 落地互补的方案乙：**以 DSH Node.js Cordis Host 为唯一主脑**，
用零外部依赖的纯 TypeScript 实现同进程行为树反应控制面，直接赋能 DSH 原生会话、沙箱审批与既有插件生态，
同时在磁盘 JSON 资产与离线冷路径上保持与上游 `the-harness` 的干净互操作。

## 目标体验与边界

### 1. 独立单包与双路线共存

- **顶层独立发布，不默认纳入 Atlas 聚合包**：本插件向根会话注入模型工具、托管后台 0-Token 守望计时器，
  并接入 `agent/turn-stopping` 与 `agent/pre-step` 生命周期控制环，属于能力边界明确的独立控制面。
  默认以顶层独立包 `@miorin/dsh-behavior-tree` 安装和启停；后续如纳入聚合包，
  仅允许以默认关闭（`enabled: false`）归入 Session Atlas。
- **与 `@miorin/dsh-the-harness` 零冲突共存**：两者使用完全独立的服务名、持久化存储域（`behavior_tree_state`）、
  HTTP/SSE 路由前缀（`/api/behavior-tree/*`）、右侧栏标签页 ID（`dsh-behavior-tree`）与词条命名空间，
  用户可在同一 profile 中同时开启方案甲与方案乙，并在工作区磁盘 JSON 层共享行为树与轨迹资产。
- **零外部运行时依赖**：实时求值与守望热路径 100% 运行在 DSH Node.js Host 内，不要求本机安装 Python 或 `the-harness`；
  仅在用户显式启用离线互操作且本机存在 `the-harness` 时，按需以冷路径子进程复用上游工具。

### 2. 三级单根行为树与六原语本地结算

行为树按固定优先级将三级规则组装为一棵单根 `Selector`，确保安全熔断不可被任何用户规则覆写，并让会话临时检查点、
团队工作区规则与个人全局守望按直观层次覆盖：

```text
RootSelector
├─ 0. 引擎硬熔断守卫（全局/会话 Kill-switch、单轮连续 steer 上限、时间窗唤醒速率上限）
├─ 1. 会话临时子树（绑定于当前会话，随会话销毁自动回收）
├─ 2. 工作区行为树（<workspace>/.dsh/behavior-tree/tree.json，Git 版本化；可选只读兼容 tree/*.json）
├─ 3. 全局行为树（$DSH_HOME/behavior-tree/tree.json，个人跨项目通用守望与护栏）
└─ 4. 默认兜底分支（未命中任何规则时返回 nothing，0 Token、不打扰对话）
```

叶子动作严格收敛于六种正交控制原语，不引入图灵完备脚本方言：

$$\mathcal{U}_{\text{tree}} = \{\text{nothing}, \text{inject}, \text{remind}, \text{skill}, \text{stop}, \text{wake}\}$$

- **0-Token 本地结算优先**：`nothing`、`remind`、纯本地 `skill`（如 `git status`、
  断链/构建预检）与 `stop` 均在不调用模型的前提下完成结算；`inject` 仅将补充上下文排入下次真正推理，不主动唤醒空闲会话。
- **按需唤醒模型**：仅当规则显式判定 Tree Miss、确定性校验失败需要修复或目标后置条件（`achieve_hole`）未满足时，
  才经 `wake` 唤醒大模型（空闲时发新回合，回合尾拦截时在同轮内续跑一步）。
- **沙盘与线上 100% 同源**：决策求值与副作用执行彻底分离，Dry-Run 沙盘和 Shadow 影子陪跑复用同一纯求值函数，
  零外部副作用、零模型调用、命中路径与线上行为完全一致。

### 3. 四处原生界面触点

所有界面均挂载于 DSH 公开插槽并遵循宿主主题 Token 与 8 语本地化（`en`、`zh`、`ja`、`de`、`es`、`fr`、`pt`、`ru`）：

1. **插件详情页设置（`plugins.bundle.config`）**：基于 `@miorin/dsh-plugin-knobs-ui` 提供全局反射总开关、
   单轮护栏续跑上限（`maxSteersPerTurn`）、最小唤醒冷却窗、工作区 `tree/` 兼容读取开关与实时引擎状态摘要。
2. **右侧栏行为树检查台（`sidebar.right.pane.tab`）**：四段式视图——
   三级拼合树拓扑（含作用域与 `Shadow` / `Replayed` / `Active` 证据徽章、0-Token 吸收 vs 模型唤醒计数）、
   实时黑板 `B_t` 与活跃 0-Token 守望列表、交互式 **0-Token Dry-Run 沙盘**、以及仅限人工确认的候选规则晋升与熔断审阅卡。
3. **会话标题栏守望胶囊与总停开关（`conversation.session.header.actions`）**：
   仅当当前会话存在活跃规则、守望任务或已触发熔断时呈现紧凑状态胶囊，点开可查看吸收计数、
   一键暂停当前会话全部反射（Kill-switch）并直达右侧栏检查台；无活跃规则的普通会话返回空、零视觉噪音。
4. **回合尾部静默溯源条（`conversation.chat.turnTail`）**：
   凡是由行为树 `wake` 启动或经回合尾护栏同轮 `steer` 介入的回合，在回复底部渲染一行可折叠溯源条，
   展示触发节点路径与原因并支持一键定位到右侧栏对应节点；普通人类回合零 DOM 占位。

### 4. 安全、权限与防反射风暴铁律

- **硬权限边界位于树下**：`skill` 动作经 DSH 原生工具管道与受控子进程执行，
  始终受权限守卫、审批与 OS 沙箱约束，改写树规则无法绕过安全层。
  后台静默 Tick 遇到需要人工交互确认（`ask`）的工具时，立即中止静默分支并降级为待办提醒或 `wake`，
  绝不在后台挂死等待弹窗或越权放行。
- **非人类身份严格隔离**：行为树发出的 `wake`、
  `steer` 与 `inject` 消息一律携带非 `'user'` 的结构化 `source`（`kind: 'behavior-tree'`），
  确保永远不冒充人类直接指令，严格守住 `Goal` 等工具的人类授权边界。
- **防反射风暴硬熔断**：所有有副作用或唤醒分支强制配置冷却窗；
  单回合经 `agent/turn-stopping` 触发的连续 `steer` 次数硬封顶（默认 `2` 次），并叠加时间窗唤醒速率上限。
  超限时强制短路为 `nothing` 并展示人类可见的熔断诊断提示，杜绝无人看守空转烧额度。
- **模型可观测可提议、人类独占放权**：
  仅对根会话（非 `subagent`）暴露静态前缀稳定的极简提示词段（无活跃规则时返回空字符串，
  0 Token 开销）及 `behavior_tree` 工具（`inspect`、`dry_run`、`watch`、`propose`）。
  将规则从 `shadow` / 候选区晋升写入持久活跃 `tree.json`、
  放宽熔断限流或解除用户锁定的 Kill-switch 严格限定为人类 UI 独占操作，模型不可自批。
- **零私有会话事件污染**：绝不向 Session 日志写入自定义未知事件类型；高频 Tick 轨迹、
  黑板持久状态与守望表存于插件独立 `storageDomain`，停用或卸载本插件后，一切曾由行为树介入的历史会话均可正常重开。

### 5. 三阶段演进路线

| 阶段 | 目标版本 | 交付范围 |
| --- | --- | --- |
| **Phase 1（核心闭环）** | `0.1.0` | 纯 TS `evaluateTree` 内核、结构化 JSON 谓词、三级树加载与 `upstream-codec`、六原语解释器、自立 0-Token Watchers、`turn-stopping` / `workspace/changes` 回合尾护栏与防风暴门禁、`behavior_tree` 工具与四处原生 UI |
| **Phase 2（CDL 混合骨架）** | `0.2.0` | 吸收 `achieves` / `check` / `achieve_hole` 契约，将获批 Plan 或长期 Goal 绑定为会话级机械验收树，确定性步骤 0-Token 推进、开放步骤由后置 `check` 验收 |
| **Phase 3（Shadow 与 Replay 晋升）** | `0.3.0` | `shadow: true` 旁路陪跑、`decision-trace.jsonl` 导出、纯内存离线 `Replay Precision Gate`（历史一致率 ≥ 80% 且零取消/回退负反馈）、人工晋升审阅卡与可选冷路径 `the-harness` CLI 互操作 |

## 成功标准

| 场景 | 可观察结果 |
| --- | --- |
| 0-Token 定时守望吸收 | 配置周期检查目标状态或仓库变化的 Watcher；在连续未触发条件的周期内，检查台 `nothing` 吸收计数持续递增，目标会话日志零新增、模型请求次数为 `0`。 |
| 回合尾护栏与防风暴熔断 | 回合改出断链或未通过校验时，`agent/turn-stopping` 在同一回合内经非 `'user'` `source` 触发 `steer` 让模型修复；若刻意制造无法自愈的失败，连续命中上限（默认 `2` 次）后触发防风暴熔断并正常结束回合，同时显示熔断提示。 |
| 权限隔离与后台审批安全 | 由行为树 `wake` 或 `steer` 驱动的回合尝试调用需要人类直接授权的操作（如 `create_goal`）时被宿主按非人类 `source` 拒绝；后台静默 `skill` 撞上需人工 `ask` 确认的工具时立即中止静默分支并转为提醒，不挂死宿主。 |
| 沙盘与线上求值同源 | 对同一组 `{ event, facts }` 先执行 `dry_run`（UI 沙盘或 `behavior_tree` 工具），再在真实测试夹具中触发对应事件，命中节点路径、黑板补丁与产出原语完全一致，且 `dry_run` 产生零外部副作用与零模型调用。 |
| 人工独占治理与双插件共存 | 模型通过 `behavior_tree` 工具无法直接晋升持久活跃规则或放宽防风暴上限，仅人类在 UI 确认后生效；同一 profile 同时启用 `@miorin/dsh-the-harness` 与本插件时，标签页、设置、路由与存储域零冲突。 |
| 停用卸载零残留与无损重开 | 停用或卸载本插件后，全部 Watchers 定时器、事件监听、系统提示词段、工具与 UI 插槽立即撤销，且所有曾被行为树唤醒或拦截的历史会话均可无损重开。 |
