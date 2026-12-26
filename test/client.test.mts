import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertEightLocaleParity, createTestContext, loadClientBundle } from '@miorin/dsh-plugin-test-kit'

const { plugin } = loadClientBundle(new URL('../client.js', import.meta.url), {
  expectedId: '@miorin/dsh-behavior-tree',
})

test('declares the services it injects', () => {
  assert.ok(Array.isArray(plugin.inject), 'inject must be an array')
  assert.deepEqual([...plugin.inject], ['locale'])
})

test('registers eight locales and releases them on unload', () => {
  const ctx = createTestContext()
  plugin.apply(ctx)

  assert.equal(ctx.activeEffectCount, 1, 'apply registers the locale effect')
  assert.ok(ctx.locale.hasNamespace('dsh-behavior-tree'), 'locale labels are registered under the plugin id')
  const locales = ctx.locale.getNamespace('dsh-behavior-tree')
  assert.ok(locales !== undefined)
  assertEightLocaleParity(locales)

  ctx.disposeSync()
  assert.equal(ctx.locale.hasNamespace('dsh-behavior-tree'), false, 'disposing removes the locale namespace')
  ctx.assertClean()
})
