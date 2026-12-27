import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accessLines, newAccess } from '../scripts/access.mjs'
import { plain } from '../scripts/text.mjs'

const runtime = {
  module: { path: 'a.js', sha256: '1' }, network: [{ host: 'a.example.com', purpose: 'Reads.' }], local: [{ setting: 'hub', protocols: ['http'], purpose: 'Reads.' }],
  location: { precision: 'coarse', purpose: 'Near you.' }, sendTo: { key: ['a.example.com'] },
}
const after = changes => newAccess({ runtime }, { runtime: { ...runtime, ...changes } })

test('a new build, reason or less access is nothing new', () => {
  assert.deepEqual(after({ module: { path: 'b.js', sha256: '2' }, refreshSeconds: 60, network: [{ host: 'a.example.com', purpose: 'Other words.' }], local: [], location: undefined }), [])
  assert.deepEqual(newAccess({ runtime }, {}), [])
  assert.deepEqual(after({ storageBytes: 1024 * 1024 }), [])
})

test('anything more is', () => {
  assert.deepEqual(newAccess({}, { runtime: { module: {} } }), ['code', 'storageBytes'])
  assert.deepEqual(after({ network: [...runtime.network, { host: 'b.example.com', purpose: 'Reads.' }] }), ['network'])
  assert.deepEqual(after({ local: [{ setting: 'hub', protocols: ['http', 'tcp'], purpose: 'Reads.' }] }), ['local'])
  assert.deepEqual(after({ location: { precision: 'precise', purpose: 'Near you.' } }), ['location'])
  assert.deepEqual(after({ sendTo: { key: ['a.example.com', 'local:hub'] } }), ['sendTo'])
  // A setting may have any name, also one that is a field elsewhere.
  assert.deepEqual(after({ sendTo: { ...runtime.sendTo, purpose: ['a.example.com'] } }), ['sendTo'])
  assert.deepEqual(after({ storageBytes: 2 * 1024 * 1024 }), ['storageBytes'])
  assert.deepEqual(after({ actions: true }), ['actions'])
  assert.deepEqual(after({ madeLater: { any: 'thing' } }), ['madeLater'])
  assert.deepEqual(newAccess({ runtime }, { runtime, connection: { household: true } }), ['household'])
})

test('shows the reasons as plain text', () => {
  const [line] = accessLines({ runtime: { network: [{ host: 'a.example.com', purpose: 'See [this](https://x.example)\n@jo ![](y) closes #1' }] } })
  assert.equal(line.includes('\n'), false)
  assert.equal(line.includes('@jo'), false)
  assert.equal(/(?<!\\)[[\]()#!]/.test(line), false)
  assert.equal(line.includes('https://'), false)
  assert.match(accessLines({ runtime: { network: [{ host: 'a.example.com' }] } })[0], /no reason given/)
  assert.equal(plain('Next buses.'), 'Next buses.')
})
