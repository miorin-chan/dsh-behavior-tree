面向 DeepSeek Harness（`>=0.3.0-alpha.1 <0.3.1-0`）的原生同进程行为树反应控制面独立插件。
在高频环境刺激（定时守望、回合收尾校验、工作区改动）与大模型推理之间插入零 Token 本地反射与护栏层，
无需本机 Python 或外部守护进程。

- 纯 TypeScript 无副作用求值内核，支持会话 / 工作区 / 全局三级拼装、六原语动作与 0-Token 干跑沙盘。
- 严守原生工具审批、操作系统沙箱与非人类 `source` 授权隔离，内置防反射风暴硬熔断。
- 持久规则晋升与熔断阈值仅限人类 UI 确认；可与 `@miorin/dsh-the-harness` 同 profile 零冲突共存。

[查看完整使用指南](https://github.com/miorin-chan/dsh-behavior-tree/blob/main/README.zh.md)
