import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as host from '../index.js'

function fakeHostContext() {
  const effects: Array<{ readonly label: string | undefined; readonly dispose: () => void }> = []
  const ctx = {
    effect(install: () => () => void, label?: string) {
      const dispose = install()
      effects.push({ label, dispose })
      return dispose
    },
  }
  return { ctx, effects }
}

test('exports the stable bundle row name', () => {
  assert.equal(host.name, 'dsh-behavior-tree')
})

test('normalizeConfig enables by default and disables only on literal enabled: false', () => {
  assert.deepEqual(host.normalizeConfig(undefined), { enabled: true })
  assert.deepEqual(host.normalizeConfig(null), { enabled: true })
  assert.deepEqual(host.normalizeConfig('false'), { enabled: true })
  assert.deepEqual(host.normalizeConfig({}), { enabled: true })
  assert.deepEqual(host.normalizeConfig({ enabled: true }), { enabled: true })
  assert.deepEqual(host.normalizeConfig({ enabled: 'false' }), { enabled: true })
  assert.deepEqual(host.normalizeConfig({ enabled: false }), { enabled: false })
})

test('apply registers and disposes its host lifecycle effect when enabled', () => {
  const { ctx, effects } = fakeHostContext()
  host.apply(ctx as never)
  assert.equal(effects.length, 1)
  assert.equal(effects[0]?.label, 'dsh-behavior-tree: host lifecycle')
  assert.doesNotThrow(() => effects[0]?.dispose())
})

test('apply registers nothing when enabled: false', () => {
  const { ctx, effects } = fakeHostContext()
  host.apply(ctx as never, { enabled: false })
  assert.equal(effects.length, 0)
})
