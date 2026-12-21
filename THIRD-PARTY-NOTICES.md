# Third-Party Notices

<!-- dsh-notices:attribution-only -->

`@miorin/dsh-behavior-tree` is an independent, clean-room pure TypeScript implementation for DeepSeek Harness (DSH)
with zero copied upstream source code and zero runtime dependency on external Python runtimes.

## Design Attribution

- **Project**: [EvolvingLMMs-Lab/the-harness](https://github.com/EvolvingLMMs-Lab/the-harness) (MIT License)
- **Inspired Concepts and Interop IR**:
  - Growing Behavior Tree six-primitive leaf action set (`skill`, `inject`, `wake`, `stop`, `remind`, `nothing`)
  - Shared blackboard and zero-side-effect Dry-Run evaluation separation
  - CDL skill post-condition contract metadata (`achieves` / `check` / `achieve_hole`)
  - Evidence-graded promotion (`provisional -> replayed -> validated`)
    and compatible `tree.json` / `decision-trace.jsonl` disk IR
