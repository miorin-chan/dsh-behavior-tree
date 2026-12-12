# 行为树反应控制面实现规范（DSH `0.3.0-alpha.1`）

本文记录 `@miorin/dsh-behavior-tree` 在 DeepSeek Harness `0.3.0-alpha.1`（`@deepseek-ai/cordis@4.2.0-alpha.4`）
基线上的模块边界、形式模型、宿主接缝映射、客户端协议与验证约束。
产品目标与验收标准见[产品设计](../DESIGN.md)。

## 1. 模块划分与构建约束

本插件遵循工作区「核心高度自治自包含、宿主接缝极薄」的 TypeScript 基座约定：

- **Host 与 `src/lib/` 零 `@deepseek-ai/*` 运行时依赖**：所有 DSH 包仅允许通过 `import type` 引入类型声明；构建产
  物 `index.js` 与 `lib/*.js` 不得包含任何 `@deepseek-ai/*` 的运行期导入（受 `sync-template.mts --check` 强制校验）。
- **Client 仅外置宿主模块表提供的共享包**：`react`、`react/jsx-runtime` 与 `@deepseek-ai/dsh-client-ui-primitives`
  通过 `scripts/build.mts` 的 `CLIENT_EXTERNAL` 由宿主提供，`@miorin/dsh-plugin-knobs-ui` 在构建期内联；
  全部 `ctx.<service>` 与 `ctx.remote.<namespace>` 访问受 `check-inject.mts --strict` 静态校验。

Phase 1 完整目录分工如下（当前初始化阶段仅保留最小可启停骨架 `src/host/index.ts` 与 `src/client/index.ts`，
待设计确认后按 Phase 1 逐模块落地）：

| 目录 / 文件 | 构建产物 | 职责 |
| --- | --- | --- |
| `src/lib/schema.ts` | `lib/schema.js` | 行为树 AST、谓词 AST、六原语、黑板快照、Watcher 与 HTTP/SSE 协议类型与严格校验器 |
| `src/lib/evaluator.ts` | `lib/evaluator.js` | 100% 纯函数 `evaluateTree` 求值内核、三级单根组装与防风暴装饰器求值 |
| `src/lib/upstream-codec.ts` | `lib/upstream-codec.js` | 磁盘 `tree.json`、工作区 `tree/*.json` / `.harness/tree/*.json`、`SKILL.md` CDL 与 `decision-trace.jsonl` 双向编解码 |
| `src/lib/blackboard-store.ts` | `lib/blackboard-store.js` | `storageDomain`（`behavior_tree_state` v1）持久化表与内存环形轨迹缓冲区管理 |
| `src/lib/watcher-scheduler.ts` | `lib/watcher-scheduler.js` | 0-Token 单一定时器调度器（支持退避、最小间隔限制与优雅销毁） |
| `src/lib/routes.ts` | `lib/routes.js` | 挂接 `connection.fetch` 的鉴权 `/api/behavior-tree/*` HTTP + SSE 路由 |
| `src/host/index.ts` | `index.js` | Cordis Host 入口、服务懒绑定与 `agent.ctx` 双重所有权生命周期登记 |
| `src/host/engine.ts` | （随 `index.js` 打包） | 同源核心服务方法（`inspect` / `dryRun` / `upsertWatcher` / `propose` / 人工治理操作）与事件编排 |
| `src/host/interpreter.ts` | （随 `index.js` 打包） | 六原语副作用解释器（`ctx.tools.execute`、`ctx.subprocess.spawn`、非人类 `UserMessage` 构造） |
| `src/host/tool.ts` | （随 `index.js` 打包） | 根会话限定（`origin !== 'subagent'`）的 `behavior_tree` 工具与前缀稳定 `systemPrompt.section` |
| `src/client/index.tsx` | `client.js` | Client 入口与四处槽位注册（`plugins.bundle.config`、`sidebar.right.pane.tab`、`conversation.session.header.actions`、`conversation.chat.turnTail`） |
| `src/client/inspector.tsx` | （随 `client.js` 打包） | 右侧栏四段式检查台（树拓扑、黑板/守望、0-Token Dry-Run 沙盘、人工晋升/熔断审阅卡） |
| `src/client/header-pill.tsx` | （随 `client.js` 打包） | 标题栏守望胶囊与当前会话 Kill-switch 菜单 |
| `src/client/turn-tail.tsx` | （随 `client.js` 打包） | 基于会话日志 `user/message` 派生的可折叠回合尾溯源条 |
| `src/client/settings.tsx` | （随 `client.js` 打包） | 符合工作区设置面板规范的 `@miorin/dsh-plugin-knobs-ui` 详情页配置面板 |
| `src/client/locales.ts` / `styles.ts` | （随 `client.js` 打包） | 8 语词条与仅使用 `--dsw-alias-*` 主题 Token 的作用域样式 |

## 2. 形式代数、结构化谓词与纯求值内核

### 2.1 纯求值不变量

`src/lib/evaluator.ts` 暴露唯一决策入口：

```ts
export function evaluateTree(
  tree: BehaviorTreeNode,
  blackboard: BlackboardSnapshot,
  stimulus: StimulusEvent,
  nowMs: number,
): EvaluationResult
```

该函数严格满足**零 I/O、零随机数、零时钟读取、零 Cordis 依赖**，返回：

- `matchedPath: readonly string[]`：从根到命中的叶子节点的完整节点路径；
- `visitedNodes: readonly VisitedNodeTrace[]`：
  每个途经节点的求值结果（`success` / `failure` / `skipped` / `blocked`）与耗时原因；
- `shadowPredictions: readonly ShadowPrediction[]`：同次求值中顺带评估的 `shadow: true` 候选分支预测结果；
- `blackboardPatch: Readonly<Record<string, JsonValue | null>>`：纯数据黑板增量（键值为 `null` 表示删除）；
- `action: UTreeAction`：六原语判别联合之一（`nothing` | `inject` | `remind` | `skill` | `stop` | `wake`）；
- `guardTripped?: StormGuardTrip`：若触发硬熔断（Kill-switch、冷却窗、单轮 `steer` 封顶或时间窗限流），
  记录原因与剩余冷却时间。

### 2.2 节点代数与安全谓词 AST

- **组合节点**：
  - `selector`：自左向右求值，首个命中非 `failure` 分支即短路接管；
  - `sequence`：自左向右串行求值，任一条件/步骤返回 `failure` 即中止并向上冒泡；
  - `parallel`：并发汇集多项纯条件或只读检查，支持 `policy: 'all' | 'any'`。
- **装饰器节点**：
  - `cooldown`（`cooldownMs`）：读取黑板持久槽 `cooldown.<nodeId>`，未过冷却窗返回 `failure`；
  - `maxRetriesPerTurn`（`limit`）：读取瞬态槽 `turnSteers.<sessionId>.<turn>`，超限直接短路；
  - `rateLimit`（`maxCount`、`windowMs`）：限制滑动时间窗内的唤醒或副作用次数；
  - `inverter`：反转子节点的成功/失败结果；
  - `shadow`：执行求值并写入 `shadowPredictions`，对外返回 `failure` 不截断后续生产规则、不产生副作用。
- **结构化 JSON 谓词（`when`）**：规则条件全部采用受限声明式 JSON AST，
  **严禁对规则文件使用 `eval()` 或 `new Function()`**：
  - 事件匹配：
    `{ op: 'event', name: 'turn-stopping' | 'workspace-changes' | 'pre-step' | 'watcher-tick' | 'job-settled' }`；
  - 文件路径匹配：`{ op: 'changedGlob', patterns: readonly string[] }`（安全无回溯 glob 匹配，拒绝 ReDoS）；
  - 黑板比较：
    `{ op: 'bb', key: string, cmp: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'exists', value?: JsonValue }`；
  - 布尔组合：`{ op: 'all', predicates }`、`{ op: 'any', predicates }`、`{ op: 'not', predicate }`。

### 2.3 三级单根拼装与 ID 命名空间

每次组装按固定顺序构造不可覆写的单根 `Selector`：

1. `guard:root`：检查全局 Kill-switch、会话 Kill-switch、
   单轮 `maxSteersPerTurn`（默认 `2`）与窗口唤醒限流（默认 `5 分钟内最多 3 次`）；
   任一触发立即产出 `nothing` 并附 `guardTripped`。
2. `session:<sessionId>:*`：挂载在对应 `agent.ctx` 的会话临时子树（Phase 1 支持轻量检查点，
   Phase 2 承接 CDL Plan/Goal 任务树）。
3. `ws:*`：工作区主文件 `<workspace>/.dsh/behavior-tree/tree.json`；若用户开启兼容开关，
   只读并入 `<workspace>/tree/*.json` 或 `<workspace>/.harness/tree/*.json`。
4. `global:*`：个人全局规则 `$DSH_HOME/behavior-tree/tree.json`。
5. `fallback:nothing`：兜底叶子，恒返回 `{ kind: 'nothing' }`。

## 3. DSH `0.3.0-alpha.1` 宿主接缝精确映射

对照本机安装的 `@deepseek-ai/*@0.3.0-alpha.1` 类型声明与 `app.asar` 源码核实，
相对 2026-12-11 基于 `0.2.3-alpha.4` 撰写的调研初稿，本规范落定 **4 项关键修正与精确契约**：

1. **修正 `skill` 工具调用路径（改用 `ctx.tools.execute`，不再构造 `new PtcToolRegistry`）**：
   `new PtcToolRegistry(...)` 要求宿主代码运行期导入 `@deepseek-ai/dsh-tool-registry-ptc`，
   违反工作区零 `@deepseek-ai/*` 运行期导入约束。
   DSH `0.3.0-alpha.1` 已在 `ctx.tools` 服务上直接提供
   `ctx.tools.execute(input: ToolBatchInput): Promise<ToolBatchResult>`，可直接复用完整共享管道（`tools/pre-execute`、
   审批、`ctx.tools.guard()` 与沙箱），且省略 `log` 参数时不会向会话日志写入噪音事件。
2. **修正工作区执行宿主探测（改用 `ctx.workingDirectory.host(session)`）**：
   DSH `0.3.0-alpha.1` 已将旧 `environment(session)` 替换为 `host(session)`（本地宿主返回 `undefined`，
   远端执行宿主返回 `{ id, cwd }`）。
   本地磁盘树读取与本地 `ctx.subprocess` 校验均以 `ctx.workingDirectory.host(session) === undefined` 为前提，
   避免在远端执行宿主会话中误探本机目录。
3. **落定强类型非人类 `UserMessageSource`（声明合并 `MessageSourceMap`）**：
   经核对 `@deepseek-ai/dsh-llm@0.3.0-alpha.1`（`message.d.ts`）与 `@deepseek-ai/dsh-tool-goal`，
   `MessageSourceMap` 为开放的声明合并联合类型，而 `hasDirectHumanInput` 严格校验 `source.kind === 'user'`。
   插件通过 `import type` 扩展 `MessageSourceMap['behavior-tree']`，
   用 `node:crypto` `randomUUID()` 与 `Object.freeze` 构造不可变 `UserMessage`：
   ```ts
   declare module '@deepseek-ai/dsh-llm' {
     interface MessageSourceMap {
       'behavior-tree': {
         readonly kind: 'behavior-tree'
         readonly form: 'notice'
         readonly summary: string
         readonly btAction: 'wake' | 'steer' | 'inject'
         readonly nodeId: string
         readonly nodePath: string
         readonly trigger: string
       }
     }
   }
   ```
既保证零 `@deepseek-ai/*` 运行期导入与人类授权隔离，
又借助 DSH 原生 `form: 'notice'`（`summary` ≤ 120 字符）实现无私有事件污染的会话日志溯源。
4. **落定后台静默 `skill` 防 `ask` 挂死守卫**：后台 Watchers 静默执行 `ctx.tools.execute` 期间，
   按当前调用令牌在 `'tools/pre-execute'` 瀑布流或结果检查点截断 `decision.kind === 'ask'`，
   将其立即转为 `{ kind: 'cancel' }` 并由解释器降级为待办提示或按规则转为 `wake`，彻底杜绝无界面交互时后台永久挂起。

### 3.1 四大刺激输入接缝（Stimuli）

| 刺激类型 | DSH `0.3.0-alpha.1` 公开接缝 | 关键实现约束 |
| --- | --- | --- |
| 回合收尾护栏 | `'agent/turn-stopping'`（`serial`，`Scoped<Agent>`） | 监听到收尾信号且规则产出 `steer` / `wake` 时调用 `agent.steer(msg)` 促成同轮下一步；受每轮 `(sessionId, turn)` `maxSteersPerTurn` 硬上限保护。 |
| 改动文件事实 | `'session/event'` 过滤 `event.type === 'workspace/changes'` + 可选 `ctx.get('workspaceChanges')?.summary(sessionId, seq)` | 轮次结束后直接读取官方精确改动列表；在 `'agent/turn-stopping'` 轮内需要提前探查时，仅在 `ctx.workingDirectory.host(session) === undefined` 时经 `ctx.subprocess.spawn` 运行 `git status --porcelain -z`。 |
| 步骤前硬守门 | `'agent/pre-step'`（`waterfall`） | 不接管时必须原样 `return next()`；改写消息时展开 `{ ...decision, messages }` 完整保留 `startsRequestSeries` 等控制字段。 |
| 后台 0-Token 定时守望 | 插件自有 `storageDomain`（`behavior_tree_state`）`watchers` 表 + 单一 `setTimeout` 调度器 | 绝不猴子补丁 `ctx.schedule`；定时器调用 `.unref?.()` 并在 `ctx.effect` 停用时清除；最小巡检间隔硬限 `>= 10_000 ms`。 |

### 3.2 六原语副作用解释器

| 原语 | 宿主执行落点 | 安全与性能不变量 |
| --- | --- | --- |
| `nothing` | 更新内存计数与环形 Trace（上限 100 条），按需回写黑板持久键 | **0 Token、0 Session 事件、KV Cache 零扰动** |
| `inject` | `agent.inject(btUserMessage)` | 排入 `agent/inbox/spliced` 等待下次真正推理，不唤醒空闲会话 |
| `wake` | `agent.status === 'idle'` 调 `agent.followup(btUserMessage)`；运行中调 `agent.steer(btUserMessage)` | 强制 `source.kind = 'behavior-tree'`，绝不冒充 `'user'` |
| `stop` | `agent.cancel(cause, { keepInbox: true })` 或终止插件追踪的受管作业 | 本地毫秒级熔断失控循环 |
| `remind` | 更新 `behavior_tree_state` `watchers` 表中的 `nextRunAtMs` 与退避状态 | 周期等待全程 0 Token |
| `skill` | （1）DSH 工具轨：`ctx.tools.execute({ calls, signal, agent })`（静默 Tick 省略 `log`）；（2）本地命令轨：`ctx.subprocess.spawn({ argv, cwd, stdio: { stdin: 'ignore', stdout: { maxBytes: 65536 }, stderr: { maxBytes: 65536 } }, graceMs: 3000, signal })` | 工具轨自动继承 `ctx.tools.guard()`、审批与沙箱，静默期遇 `ask` 即中止降级；命令轨禁止 shell 拼接、强制 `argv` 数组并校验本地宿主边界 |

### 3.3 `agent.ctx` 双重所有权与存储域布局

遵循 `dsh-doc/references/practices.md` 原则 2：凡挂载于 `agent.ctx` 的 `systemPrompt.section`、
会话临时子树或作用域监听器，均包装在单个 `agent.ctx.effect(...)` 内，
并将返回的 `Disposable` 同步登记在插件自身的 `Map<Agent, Disposable>` 中；
无论 Agent 销毁（`agent/disposed`）还是插件停用（根 `ctx.effect` 清理），均保证幂等回收且不抛错。

持久化存储域 `behavior_tree_state`（`version: 1`，`layout: 'single'`）仅包含 4 张 KV 表，严格验证所有读写记录：

- `settings`：全局开关、默认冷却、单轮 `steer` 封顶、窗口唤醒限流、工作区 `tree/` 兼容读取开关；
- `session_overrides`：按 `sessionId` 记录的人工 Kill-switch 暂停状态；
- `blackboard`：跨重启保留的冷却时间戳、状态指纹与守望游标；
- `watchers`：0-Token 周期守望定义、上次运行摘要与下次唤醒时间。

## 4. 模型侧契约、同源双入口与 Web UI 协议

### 4.1 根会话工具与前缀稳定提示词

- **根会话过滤**：沿用 `dsh-next-actions` 判别逻辑，
  仅对 `session.header.origin !== 'subagent'` 的根会话注册 `behavior_tree` 工具与提示词段；
  若会话头结构不可读则 fail-open 并单次记录警告。
- **0-Token 条件提示词段**：在 `agent.ctx.systemPrompt.section` 注册 `tool:behavior-tree`。
  当会话无生效规则与活跃守望、或全局/会话 Kill-switch 处于暂停态时返回空字符串（`''`，0 Token 开销）；
  存在活跃规则时，按规则 ID 字典序输出 2–3 行确定性静态摘要，告知模型哪些巡检与回合尾校验已托管给行为树，
  避免重复自建 `sleep` 轮询并保持前缀 KV Cache 稳定。
- **同源双入口（One Operation, Two Callers）**：`BehaviorTreeEngine` 对以下 4 项操作只实现一份核心逻辑，
  同时供根会话工具 `behavior_tree` 与鉴权 HTTP 路由调用：
  - `inspect`：返回当前拼合树摘要、活跃守望、黑板键与最近轨迹；
  - `dry_run`：传入 `{ event, facts }` 执行纯函数 `evaluateTree`，返回 `matchedPath`、预测 `action` 与是否 `wake`；
  - `watch`：查询、登记或删除受限 0-Token Watcher（强制 `intervalMs >= 10_000`、
    限制单会话最大数量与允许的只读探针类型）；
  - `propose`：在工作区候选目录（`<workspace>/.dsh/behavior-tree/candidates/`）写入 `shadow` 候选分支，
    或向当前会话挂载只读验收检查点。
- **人类独占放权边界**：晋升候选分支写入活跃 `tree.json`、驳回/归档候选、修改防风暴阈值与解除用户锁定的
  Kill-switch 仅经鉴权 `/api/behavior-tree/governance` 与 `/api/behavior-tree/settings` 提供，**永不暴露给模型工具**。

### 4.2 鉴权 HTTP + SSE 路由表（`connection.fetch`）

| 路径 | 方法 | 用途与校验边界 |
| --- | --- | --- |
| `/api/behavior-tree/settings` | `GET` / `POST` | 读写全局配置；未知字段、非法整数范围或超长字符串原子返回 HTTP 400 |
| `/api/behavior-tree/status` | `GET` | 汇总引擎开关、已吸收 0-Token 次数、唤醒次数与熔断状态 |
| `/api/behavior-tree/inspector` | `GET` | 按 `sessionId` / `cwd` 返回三级拼合树、黑板 `B_t`、Watchers 与候选列表 |
| `/api/behavior-tree/dry-run` | `POST` | 纯内存运行 `evaluateTree`，严格限制请求体 ≤ 128 KiB |
| `/api/behavior-tree/watchers` | `GET` / `POST` / `DELETE` | 复用同源 Watcher 增删改查逻辑 |
| `/api/behavior-tree/governance` | `POST` | 人类独占操作：`setSessionPaused`、`promoteCandidate`、`rejectCandidate`、`resetFuse`（路径限定于目标工作区 `.dsh/behavior-tree/` 内，防路径穿越） |
| `/api/behavior-tree/events` | `GET` | SSE 增量推送（`ready` / `change` / `: keepalive`），连接断开或插件卸载时全部关闭 |

### 4.3 四处客户端插槽与会话日志溯源

1. `plugins.bundle.config`（key: `@miorin/dsh-behavior-tree`）：
   仅在 `view === 'page'` 渲染 `@miorin/dsh-plugin-knobs-ui` 面板，`view === 'summary'` 返回 `null`。
2. `sidebar.right.pane.tab` + `sidebar.right.pane.tab.title`（id: `dsh-behavior-tree`，
   kind: `behavior-tree`）：渲染四段式检查台，通过 `/api/behavior-tree/events` SSE 自动刷新。
3. `conversation.session.header.actions`（id: `behavior-tree-watch`）：仅当当前会话存在活跃规则、
   守望或熔断告警时显示胶囊按钮与原生 `Menu`（内含会话暂停 `Switch` 与跳转检查台）；无规则时返回 `null`。
4. `conversation.chat.turnTail`：通过 `ctx.uiConversation.events.register` 注册轻量定义，
   仅匹配该回合中 `event.type === 'user/message'` 且 `source.kind === 'behavior-tree'` 的已提交事件，
   直接派生单行可折叠溯源条（展示 `nodePath`、`trigger`、`summary`），不在客户端重新扫描全量日志，
   也不依赖私有 Session 事件类型。

## 5. 上游 `the-harness` 资产互操作（`upstream-codec.ts`）

- **主路径与兼容路径**：
  DSH 原生工作区树存放于 `<workspace>/.dsh/behavior-tree/tree.json`（候选位于 `candidates/*.json`）；
  启用兼容选项时，按只读方式兼容解析 `the-harness` 风格的 `<workspace>/tree/*.json`、
  `<workspace>/.harness/tree/*.json` 以及 `SKILL.md` 中的 `achieves` / `check` 字段。
- **字段映射**：统一把上游节点字段（`kind`/`type`、`when`/`event`、`action`/`do`、`children`/`nodes`、
  `evidence`、`cdl`）规范化为内部强类型 AST，未知字段保留在扩展元数据中避免静默丢弃。
- **轨迹导出与冷路径互操作（Phase 3）**：按与 `the-harness` 兼容的 JSONL 行格式导出 `decision-trace.jsonl`，
  便于离线运行内存 `Replay Precision Gate`（≥ 80% 一致率且零用户取消/回退负反馈），
  或在用户显式请求时经 `ctx.subprocess` 调用本机 `the-harness` 离线工具，不反向绑架实时控制面。

## 6. 验证矩阵与护栏

每次阶段交付均须通过以下全套验证：

1. **单元与契约测试（`npm test`）**：覆盖纯函数 `evaluateTree`（全部控制流、谓词、冷却、防风暴与边界输入）、
   `upstream-codec` 双向编解码与畸形输入拒绝、非人类 `source` 隔离、后台 `ask` 审批拦截、
   HTTP 路由校验与 4 处客户端插槽注册/卸载清理。
2. **类型与产物一致性（`npm run check` / `npm pack --dry-run --json`）**：校验 `.mts` 工具编译、
   TypeScript 类型检查、产物防漂移与包文件清单。
3. **工作区静态护栏**：
   - `node tools/new-dsh-plugin/cli.mts --check plugins/dsh-behavior-tree`
   - `node tools/dsh-plugin-ts/check-inject.mts --strict dsh-behavior-tree`
   - `node tools/dsh-plugin-ts/sync-template.mts --check dsh-behavior-tree`
   - `node tools/dsh-plugin-ts/check-target.mts --dsh 0.3.0-alpha.1 --engines-only`
4. **文档规范**：`./docs/scripts/reflow md ...` 与工作区 `node tools/check-md-links.mts`。
5. **实机一次性 Profile 验收（Phase 1 起）**：在隔离 `DSH_HOME` 中验证启用/停用、
   与 `@miorin/dsh-the-harness` 同载共存、无头金丝雀零退槽/零报错及历史会话无损重开。
