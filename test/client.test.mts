import assert from 'node:assert/strict'
import { test } from 'node:test'

interface ModuleRegistration {
  readonly id: string
  readonly factory: () => {
    readonly inject: readonly string[]
    readonly apply: (ctx: unknown) => void
  }
}

/** Capture the module registration the browser module loader would receive. */
let registration: ModuleRegistration | undefined
;(globalThis as unknown as {
  window: {
    __ModuleLoader__: {
      load(entry: ModuleRegistration): void
    }
  }
}).window = {
  __ModuleLoader__: {
    load(entry) {
      registration = entry
    },
  },
}

await import('../client.js')

assert.ok(registration !== undefined, 'client bundle must register with window.__ModuleLoader__')
assert.equal(registration.id, '@miorin/dsh-behavior-tree')
const plugin = registration.factory()

/** A minimal client host: recorded effects and a locale service with real disposal. */
function fakeContext() {
  const effects: Array<{ readonly label: string | undefined; readonly dispose: () => void }> = []
  const registered = new Map<string, Record<string, Record<string, string>>>()
  const ctx = {
    effect(install: () => () => void, label?: string) {
      const dispose = install()
      effects.push({ label, dispose })
      return dispose
    },
    locale: {
      register(namespace: string, labels: Record<string, Record<string, string>>) {
        registered.set(namespace, labels)
        return () => {
          registered.delete(namespace)
        }
      },
    },
  }
  return { ctx, effects, registered }
}

test('declares the services it injects', () => {
  assert.ok(Array.isArray(plugin.inject), 'inject must be an array')
  assert.deepEqual([...plugin.inject], ['locale'])
})

test('registers eight locales and releases them on unload', () => {
  const { ctx, effects, registered } = fakeContext()
  plugin.apply(ctx)

  assert.equal(effects.length, 1, 'apply registers the locale effect')
  assert.ok(registered.has('dsh-behavior-tree'), 'locale labels are registered under the plugin id')
  const locales = registered.get('dsh-behavior-tree')
  assert.ok(locales !== undefined)
  assert.equal(Object.keys(locales).length, 8, 'every built-in DSH locale has labels')

  for (const effect of effects) effect.dispose()
  assert.equal(registered.has('dsh-behavior-tree'), false, 'disposing removes the locale namespace')
})
