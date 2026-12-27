import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalogProblems, compareVersions, indexText, readCatalog } from '../scripts/catalog.mjs'
import { buses, catalogOf, entryOf } from './fake.mjs'

const entry = entryOf(buses())

test('this repository’s own files are right', async () => assert.deepEqual(catalogProblems(await readCatalog()), []))

test('the index lists every extension that isn’t withdrawn, by title, and what is blocked', () => {
  const trains = entryOf(buses({ repository: 'al/haku-trains', id: 'al.trains', title: 'A trains' }))
  const gone = entryOf(buses({ repository: 'al/haku-gone', id: 'al.gone', title: 'Gone' }), { withdrawn: '2026-12-28' })
  const catalog = { ...catalogOf(entry, trains, gone), blocked: [{ repository: 'al/haku-gone', reason: 'Harmful.' }] }
  assert.deepEqual(catalogProblems(catalog), [])
  const index = JSON.parse(indexText(catalog))
  assert.deepEqual(index.extensions.map(item => item.repository), ['al/haku-trains', 'jo/haku-buses'])
  assert.deepEqual(index.blocked, catalog.blocked)
})

test('refuses what Haku could not read', () => {
  const problem = (changes, blocked = []) => catalogProblems({ ...catalogOf({ ...entry, ...changes }), blocked }).join(' ')
  assert.match(problem({ description: 'a\nb' }), /description/)
  assert.match(problem({ commit: 'main' }), /commit/)
  assert.match(problem({ extra: 1 }), /extra isn't a field/)
  assert.match(problem({ withdrawn: true }), /withdrawn must be a date/)
  assert.match(problem({}, [{ repository: 'jo/haku-buses' }]), /reason/)
  assert.match(problem({}, [{ repository: 'jo/haku-buses', versions: [], reason: 'Harmful.' }]), /versions/)
  assert.match(catalogProblems(catalogOf(entry, { ...entry, repository: 'al/haku-buses', title: 'BUSES!' })).join(' '), /already has this id.*already has this title/)
})

test('compares versions as numbers', () => assert.deepEqual(['1.10.0', '1.9.0', '1.9.1'].sort(compareVersions), ['1.9.0', '1.9.1', '1.10.0']))
