# @miorin/dsh-behavior-tree（行为树反应控制面）

[English](README.md)

面向 DeepSeek Harness（`>=0.3.0-alpha.1 <0.3.1-0`）的原生同进程行为树反应控制面独立插件。

> 当前状态：已完成独立仓库初始化与产品/实现设计定稿（`0.1.0` 最小可启停骨架）；
> 待设计确认后进入 Phase 1 核心运行模块编码。

## 用途与边界

- **零外部依赖的 0-Token 本地反射层**：
  在 DSH Node.js Host 同进程内以纯 TypeScript 求值 Git 版本化行为树（`<workspace>/.dsh/behavior-tree/tree.json`，
  并可选只读兼容 `EvolvingLMMs-Lab/the-harness` 的 `tree/*.json`），无需本机 Python 或外部守护进程。
- **六原语本地结算与干跑同源**：常规巡检与确定性校验通过 `nothing` / `remind` / `skill` / `stop` / `inject` 在本地闭环，
  仅在规则未覆盖或校验失败时经 `wake` 唤醒模型；Dry-Run 沙盘与线上复用同一纯求值函数。
- **直连 DSH `0.3.0-alpha.1` 公开接缝与硬安全护栏**：接入 `agent/turn-stopping`、
  `workspace/changes`、`ctx.tools.execute` 与 `ctx.subprocess`，强制非 `'user'` `source` 权限隔离、
  后台静默 `ask` 审批降级与防反射风暴硬熔断。
- **顶层独立发布与双路线共存**：默认独立安装（不强制归入 Atlas 聚合包），与方案甲 `@miorin/dsh-the-harness` 在存储域、
  路由与界面插槽完全隔离，可同 profile 共存。

## 源码构建与验证

```sh
pnpm install
npm test
npm run check
```

在 DSH **插件 → 添加插件** 中选择本目录（或使用 `plugin_manager install_bundle`）安装。
插件显示为 **行为树反应控制面**，停用时立即清理全部已注册资源。

## 项目文档

- [产品设计](DESIGN.md)
- [DSH 0.3.0-alpha.1 实现规范](docs/IMPLEMENTATION.md)
- [项目文档索引](docs/README.md)
