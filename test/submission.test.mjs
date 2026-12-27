import assert from 'node:assert/strict'
import { test } from 'node:test'
import { repositoryFrom } from '../scripts/release.mjs'
import { answer, checkSubmission, proposal } from '../scripts/submission.mjs'
import { buses, catalogOf, entryOf, fakeGitHub, sha } from './fake.mjs'

const body = '### Repository\n\nhttps://github.com/Jo/haku-buses\n\n### What it does\n\nBuses.\n'
const official = [{ repository: 'satorusaka/haku-plex', title: 'Plex', id: 'satorusaka.plex' }]
const check = async (manifest, { about, files, catalog = catalogOf(), text = body } = {}) =>
  checkSubmission(text, catalog, { taken: official, github: fakeGitHub({ 'jo/haku-buses': { releases: manifest ? { [manifest.version]: manifest } : {}, about, files } }) })
const problems = async (...args) => (await check(...args)).problems.join(' ')

test('reads the repository from the form', () => {
  assert.equal(answer(body.replaceAll('\n', '\r\n'), 'Repository'), 'https://github.com/Jo/haku-buses')
  for (const text of ['jo/haku-buses', ' https://github.com/jo/haku-buses.git ', 'https://github.com/jo/haku-buses/']) assert.equal(repositoryFrom(text), 'jo/haku-buses')
  for (const text of ['', 'https://evil.example/jo/haku-buses', 'jo/haku-buses; rm -rf /', '../jo/x', '$(id)/x']) assert.equal(repositoryFrom(text), undefined)
})

test('a good release passes, pinned to its commit', async () => {
  const result = await check(buses())
  assert.deepEqual(result.problems, [])
  assert.equal(result.release.commit, sha('jo/haku-buses1.0.0'))
  const text = proposal(result, 'jo', 4)
  assert.match(text, /api\.example\.com/)
  assert.match(text, /Closes #4/)
  assert.doesNotMatch(text, /Submitted by/)
  assert.match(proposal(result, 'sam', 4), /Submitted by sam/)
})

test('takes the newest release by number', async () => {
  const github = fakeGitHub({ 'jo/haku-buses': { releases: { '1.9.0': buses({ version: '1.9.0' }), '1.10.0': buses({ version: '1.10.0' }) } } })
  assert.equal((await checkSubmission(body, catalogOf(), { taken: [], github })).release.version, '1.10.0')
})

test('says what is wrong', async () => {
  assert.match(await problems(buses(), { about: { private: true } }), /isn’t public/)
  assert.match(await problems(buses(), { about: { full_name: 'jo/moved' } }), /moved to jo\/moved/)
  assert.match(await problems(buses(), { about: { license: null, has_issues: false, archived: true } }), /archived.*Issues.*license/)
  assert.match(await problems(undefined), /Publish a release/)
  assert.match(await problems(buses({ repository: 'al/other' })), /names the repository/)
  assert.match(await problems(buses({ description: undefined, icon: undefined })), /description.*icon/)
  assert.match(await problems(buses({ id: 'satorusaka.plex', title: 'plex' })), /already has the id.*already called/)
  assert.match(await problems(buses({ id: 'haku.buses', title: 'Home Assistant' })), /come with Haku.*already called/)
  assert.match(await problems(buses(), { files: {} }), /runtime\/main\.js is missing/)
  assert.match(await problems(buses({ widgets: 3, runtime: { network: 'x' } })), /isn’t one that haku build writes/)
  assert.match(await problems(buses(), { catalog: catalogOf(entryOf(buses())) }), /already in the catalog/)
  assert.match(await problems(buses(), { catalog: { ...catalogOf(), blocked: [{ repository: 'jo/haku-buses', reason: 'Harmful.' }] } }), /blocked/)
  assert.match(await problems(buses(), { text: 'hello' }), /Give the address/)
})

test('a withdrawn extension can come back', async () => assert.equal(await problems(buses(), { catalog: catalogOf(entryOf(buses(), { withdrawn: '2026-12-28' })) }), ''))
