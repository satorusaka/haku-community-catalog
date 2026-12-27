// The nightly look for new releases, in two steps with `haku verify` between them. `find` reads every listed
// repository. `apply` moves the pins of releases that passed and ask for nothing new, opens a pull request for the ones
// a person must look at, and an issue for the ones their author must fix.
import { appendFile } from 'node:fs/promises'
import { newAccess } from './access.mjs'
import { openIssue, openPullRequest, pushMain, verifyResults } from './bot.mjs'
import { compareVersions, readCatalog, sameName, writeEntry, writeIndex } from './catalog.mjs'
import { checkRelease, manifestAt, newestVersion, officialExtensions, tagCommit } from './release.mjs'
import { code, plain } from './text.mjs'

/** What one run takes on, in releases and in characters: Linux limits the text one job hands another. The rest wait for the next night. */
const perNight = { releases: 50, characters: 100_000 }
const kinds = { code: 'runs code', network: 'new addresses', local: 'new devices', addresses: 'new addresses the Owner enters', location: 'location', household: 'location', sendTo: 'sends a secret somewhere new',
  storageBytes: 'more storage', actions: 'controls', oauth: 'sign-in', events: 'interrupts displays', photos: 'photos', pictures: 'pictures from any website' }

/** What is new in one listed extension: undefined for nothing, `problems` for something its author must fix, or its next release. */
export async function nextRelease(entry, { entries, taken, blocked = [], github }) {
  const { repository, version } = entry
  if (await tagCommit(repository, version, github) !== entry.commit) return { repository, version, problems: [`The tag v${version} is gone or moved. Haku refuses this release until a new one is published.`] }
  const newest = await newestVersion(repository, github)
  if (!newest || compareVersions(newest, version) <= 0) return undefined
  if (blocked.some(block => block.repository === repository && (!block.versions || block.versions.includes(newest)))) return undefined
  const { problems, release, manifest, lines } = await checkRelease(repository, { entries, taken, version: newest, github })
  if (problems.length) return { repository, version: newest, problems }
  if (release.id !== entry.id) return { repository, version: newest, problems: [`The id changed from ${entry.id} to ${release.id}. It must stay the same.`] }
  const before = await manifestAt(repository, entry.commit, github)
  if (before?.digest !== entry.manifestDigest) return { repository, version, problems: ['The listed release can’t be read any more.'] }
  const waits = [...new Set(newAccess(before.manifest, manifest).map(kind => kinds[kind] ?? kind))]
  if (sameName(release.title) !== sameName(entry.title)) waits.push('a new name')
  return { repository, version: newest, problems: [], waits, lines: waits.length ? lines : [], release: { ...release, added: entry.added } }
}

export async function find(catalog, { taken, github } = {}) {
  const found = []
  for (const { entry } of catalog.entries.filter(({ entry }) => !entry.withdrawn)) {
    // One repository that doesn't answer doesn't keep the others waiting.
    try {
      const next = await nextRelease(entry, { entries: catalog.entries, taken, blocked: catalog.blocked, github })
      if (next) found.push(next)
    } catch (error) { console.error(`${entry.repository}: ${error.message}`) }
  }
  return found
}

/** What tonight takes on: updates that need nobody first, then ones for a person, then problems. */
export function tonight(found) {
  const order = item => item.release ? Number(item.waits.length > 0) : 2
  let characters = 0
  return found.toSorted((a, b) => order(a) - order(b)).slice(0, perNight.releases).filter(item => (characters += Buffer.byteLength(JSON.stringify(item))) <= perNight.characters)
}

/** What to do with each release found, given how `haku verify` ended for it: 'success', 'failure', or anything else to try again tomorrow. */
export function plan(found, results) {
  const moves = [], reviews = [], problems = []
  for (const item of found) {
    const result = results.get(item.repository)
    if (!item.release) problems.push(item)
    else if (result === 'failure') problems.push({ ...item, problems: ['haku verify found a problem. Run it in your repository to see it.'] })
    else if (result === 'success') (item.waits.length ? reviews : moves).push(item)
  }
  return { moves, reviews, problems }
}

export const reviewText = ({ repository, release, waits, lines }, before) => [
  `${plain(release.title)} ${release.version} asks for something new, so it waits for a person: **${waits.map(plain).join(', ')}**.`, '',
  `[What changed](https://github.com/${repository}/compare/${before.commit}...${release.commit}) · [Files at this release](https://github.com/${repository}/tree/${release.commit})`, '',
  '**What it may do now**', '', ...lines.map(text => `- ${text}`), '',
  'The automatic checks passed. Merging offers the update. Haku still asks each Owner before it allows new access.',
].join('\n')

if (import.meta.main) {
  const [command] = process.argv.slice(2)
  if (command === 'find') {
    const found = tonight(await find(await readCatalog(), { taken: await officialExtensions() }))
    const verify = found.filter(item => item.release).map(({ repository, release }) => ({ repository, commit: release.commit }))
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `found=${JSON.stringify(found)}\nverify=${JSON.stringify(verify)}\n`)
    for (const { repository, version, problems, waits } of found) console.log(`${repository} ${version}: ${problems.join(' ') || (waits.length ? `waits for a person (${waits.join(', ')})` : 'ready')}`)
  } else if (command === 'apply') {
    const { entries } = await readCatalog()
    const listed = new Map(entries.map(({ entry }) => [entry.repository, entry]))
    // Someone may have changed an entry since `find` read it.
    const found = JSON.parse(process.env.FOUND).filter(item => listed.has(item.repository) && !listed.get(item.repository).withdrawn)
    const { moves, reviews, problems } = plan(found, await verifyResults())
    for (const { release } of moves) await writeEntry(release)
    await writeIndex()
    pushMain(moves.length === 1 ? `Update ${moves[0].repository} to ${moves[0].version}` : `Update ${moves.length} extensions`)
    for (const item of reviews) await openPullRequest({ branch: `update/${item.repository.replace('/', '--')}`, title: `Update ${item.repository} to ${item.version}`, body: reviewText(item, listed.get(item.repository)), entry: item.release, once: true })
    for (const item of problems) await openIssue({ title: `${item.repository} ${item.version} can’t be offered`, body: `@${item.repository.split('/')[0]}, Haku keeps offering ${code(listed.get(item.repository).version)} for now.\n\n${item.problems.map(text => `- ${plain(text)}`).join('\n')}\n\nPublish a new release with the fix. It’s found the next night.` })
  } else throw new Error('Use find or apply.')
}
