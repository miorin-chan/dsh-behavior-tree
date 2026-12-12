/**
 * Browser half of `@miorin/dsh-behavior-tree`.
 *
 * Initial lifecycle skeleton registering the eight-locale UI namespace inside
 * `ctx.effect` so disabling the bundle removes all client registrations
 * cleanly. Phase 1 surfaces (detail settings, right-sidebar inspector, session
 * header watch pill, and turn-tail provenance strip) are specified in
 * `DESIGN.md` and `docs/IMPLEMENTATION.md`.
 *
 * @module @miorin/dsh-behavior-tree/client
 */

import type { Context } from '@deepseek-ai/cordis'
import type { BuiltInLocaleId, LocaleId } from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'

type LabelKey = 'tabTitle' | 'statusIdle'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'dsh-behavior-tree': LabelKey
  }
}

const NS = 'dsh-behavior-tree'

/** Runtime UI strings across all eight DSH locales; Plugin Manager reads `locale/*.json`. */
const LABELS: Record<BuiltInLocaleId, Record<LabelKey, string>> & Record<LocaleId, Record<LabelKey, string>> = {
  en: {
    tabTitle: 'Behavior Tree',
    statusIdle: 'No active reflexes',
  },
  zh: {
    tabTitle: '行为树',
    statusIdle: '暂无活跃反射规则',
  },
  ja: {
    tabTitle: 'ビヘイビアツリー',
    statusIdle: '有効な反射ルールはありません',
  },
  de: {
    tabTitle: 'Verhaltensbaum',
    statusIdle: 'Keine aktiven Reflexregeln',
  },
  es: {
    tabTitle: 'Árbol de comportamiento',
    statusIdle: 'Sin reglas de reflejo activas',
  },
  fr: {
    tabTitle: 'Arbre de comportement',
    statusIdle: 'Aucune règle réflexe active',
  },
  pt: {
    tabTitle: 'Árvore de comportamento',
    statusIdle: 'Nenhuma regra reflexa ativa',
  },
  ru: {
    tabTitle: 'Дерево поведения',
    statusIdle: 'Нет активных рефлексных правил',
  },
}

export const inject = ['locale'] as const

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, LABELS), 'dsh-behavior-tree: locale')
}
