import assert from 'node:assert/strict'
import { test } from 'node:test'
import { find, plan, tonight } from '../scripts/nightly.mjs'
import { buses, catalogOf, entryOf, fakeGitHub, sha } from './fake.mjs'

const entry = entryOf(buses())
const look = async (releases, { catalog = catalogOf(entry), ...rest } = {}) => (await find(catalog, { taken: [], github: fakeGitHub({ 'jo/haku-buses': { releases: { '1.0.0': buses(), ...releases }, ...rest } }) }))[0]

test('nothing new, nothing found', async () => {
  assert.equal(await look({}), undefined)
  assert.equal(await look({ '0.9.0': buses({ version: '0.9.0' }) }), undefined)
  assert.equal(await look({ '1.1.0': buses({ version: '1.1.0' }) }, { catalog: catalogOf({ ...entry, withdrawn: '2026-12-28' }) }), undefined)
  assert.equal(await look({ '1.1.0': buses({ version: '1.1.0' }) }, { catalog: { ...catalogOf(entry), blocked: [{ repository: 'jo/haku-buses', versions: ['1.1.0'], reason: 'Harmful.' }] } }), undefined)
})

test('a release that asks for nothing new moves by itself', async () => {
  const found = await look({ '1.1.0': buses({ version: '1.1.0' }) })
  assert.deepEqual([found.waits, found.release.commit, found.release.added], [[], sha('jo/haku-buses1.1.0'), '2026-12-27'])
})

test('one that asks for more, or has a new name, waits for a person', async () => {
  const { runtime } = buses()
  assert.deepEqual((await look({ '1.1.0': buses({ version: '1.1.0', runtime: { ...runtime, network: [...runtime.network, { host: 'b.example.com', purpose: 'Reads.' }] } }) })).waits, ['new addresses'])
  assert.deepEqual((await look({ '1.1.0': buses({ version: '1.1.0', title: 'My bank' }) })).waits, ['a new name'])
})

test('a moved tag or a changed id is a problem', async () => {
  assert.match((await look({}, { moved: '1.0.0' })).problems[0], /gone or moved/)
  assert.match((await look({ '1.1.0': buses({ version: '1.1.0', id: 'jo.other' }) })).problems[0], /id changed/)
})

test('one repository that fails doesn’t stop the others', async () => {
  const github = fakeGitHub({ 'jo/haku-buses': { releases: { '1.0.0': buses(), '1.1.0': buses({ version: '1.1.0' }) } } })
  const broken = { ...github, api: async path => { if (path.includes('/al/')) throw new Error('503'); return github.api(path) } }
  const found = await find(catalogOf({ ...entry, repository: 'al/haku-x' }, entry), { taken: [], github: broken })
  assert.deepEqual(found.map(item => item.repository), ['jo/haku-buses'])
})

test('only a passed haku verify moves a pin', () => {
  const item = (repository, waits = []) => ({ repository, version: '1.1.0', problems: [], waits, release: { repository } })
  const found = [item('a/pass'), item('a/fail'), item('a/lost'), item('a/more', ['location']), { repository: 'a/bad', version: '1.1.0', problems: ['x'] }]
  const { moves, reviews, problems } = plan(found, new Map([['a/pass', 'success'], ['a/fail', 'failure'], ['a/lost', 'cancelled'], ['a/more', 'success']]))
  assert.deepEqual([moves, reviews, problems].map(list => list.map(({ repository }) => repository)), [['a/pass'], ['a/more'], ['a/fail', 'a/bad']])
  assert.deepEqual(tonight(found.toReversed()).map(({ repository }) => repository).slice(-2), ['a/more', 'a/bad'])
  assert.ok(JSON.stringify(tonight(Array.from({ length: 80 }, () => ({ ...item('a/pass'), lines: ['x'.repeat(5000)] })))).length < 110_000)
})
