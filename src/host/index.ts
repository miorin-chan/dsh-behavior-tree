/**
 * Host half of `@miorin/dsh-behavior-tree`.
 *
 * Initial toggleable lifecycle skeleton aligned with `DESIGN.md` and
 * `docs/IMPLEMENTATION.md`. Every DSH dependency stays strictly type-only
 * (`import type`) so the emitted `index.js` carries zero runtime
 * `@deepseek-ai/*` imports.
 *
 * @module @miorin/dsh-behavior-tree
 */

import type { Context } from '@deepseek-ai/cordis'

/** Stable bundle identifier matching `cordis.patch.yml`. */
export const name = 'dsh-behavior-tree'

/** Bundle-row configuration accepted from `cordis.patch.yml`. */
export interface BehaviorTreePluginConfig {
  readonly enabled: boolean
}

/** Only a literal `enabled: false` turns the bundle off. */
export function normalizeConfig(raw: unknown): BehaviorTreePluginConfig {
  const disabled = raw !== null && typeof raw === 'object' && 'enabled' in raw && raw.enabled === false
  return { enabled: !disabled }
}

/**
 * Activate the Host lifecycle boundary for `@miorin/dsh-behavior-tree`.
 *
 * Phase 1 runtime modules (pure tree evaluator, Watchers scheduler, turn-end
 * guardrails, six-primitive interpreter, `behavior_tree` tool, and HTTP+SSE
 * routes) attach inside this effect once the design is approved for coding.
 */
export function apply(ctx: Context, config?: unknown): void {
  if (!normalizeConfig(config).enabled) return

  ctx.effect(() => () => {
    // Lifecycle cleanup hook for Phase 1 runtime resources.
  }, 'dsh-behavior-tree: host lifecycle')
}
