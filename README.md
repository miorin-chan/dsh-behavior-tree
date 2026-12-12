# @miorin/dsh-behavior-tree

[简体中文](README.zh.md)

Native in-process behavior-tree reactive control plane for DeepSeek Harness (`>=0.3.0-alpha.1 <0.3.1-0`).

> Status: repository scaffolded and product/implementation design finalized (`0.1.0` skeleton).
> Phase 1 core runtime implementation begins once the finalized design is reviewed.

## Purpose

- **Zero-token local reflex layer**: evaluates Git-versioned behavior trees (`<workspace>/.dsh/behavior-tree/tree.json`,
  optional read-only compatibility with `EvolvingLMMs-Lab/the-harness` `tree/*.json`)
  in pure TypeScript inside DSH's Node.js Host—with zero Python or external daemon dependencies.
- **Six orthogonal leaf actions**: settles routine checks locally (`nothing`, `remind`, `skill`, `stop`,
  `inject`) and wakes the model (`wake`) only on Tree Miss, guardrail failures, or unmet post-conditions.
- **Native DSH integration & safety boundaries**: connects directly
  to DSH `0.3.0-alpha.1` public seams (`agent/turn-stopping`, `workspace/changes`,
  `ctx.tools.execute`, `ctx.subprocess`), enforces non-`'user'` message `source` isolation,
  aborts silent background `ask` approvals cleanly, and applies hard reflex-storm circuit breakers.
- **Standalone & coexistent**: ships as a top-level independent bundle (outside Atlas aggregates by default)
  and coexists without conflicts alongside `@miorin/dsh-the-harness`.

## Getting Started (Source Checkout)

```sh
pnpm install
npm test
npm run check
```

In DSH **Plugins → Add plugin**, select this directory (or use `plugin_manager install_bundle`).
The bundle appears as **Behavior Tree Control Plane** and unloads cleanly when disabled.

## Documentation

- [Product Design (Chinese)](DESIGN.md)
- [Implementation Specification for DSH 0.3.0-alpha.1 (Chinese)](docs/IMPLEMENTATION.md)
- [Documentation Index](docs/README.md)
