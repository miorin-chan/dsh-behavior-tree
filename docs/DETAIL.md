Standalone native behavior-tree control plane for DeepSeek Harness (`>=0.3.0-alpha.1 <0.3.1-0`).
Inserts an in-process, zero-token reactive layer between high-frequency stimuli (watchers, turn-stopping checks,
workspace changes) and model inference—with zero Python or external daemon dependencies.

- Pure TypeScript evaluator with three-tier tree assembly (Session, Workspace, Global) and six orthogonal leaf actions.
- Strict safety boundaries: native tool guards and OS sandbox stay beneath the tree,
  non-human `source` isolation protects direct-human authority, and hard circuit breakers stop reflex storms.
- Human-only promotion for persistent rules; coexists cleanly alongside `@miorin/dsh-the-harness` in the same profile.

[Read full usage guide](https://github.com/miorin-chan/dsh-behavior-tree/blob/main/README.md)
