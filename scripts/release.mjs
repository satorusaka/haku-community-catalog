// The checks that read a repository without running anything from it.
import { createHash } from 'node:crypto'
import { compareVersions, isId, isLine, isRepository, isVersion, sameName } from './catalog.mjs'
import { accessLines } from './access.mjs'
import { github as realGitHub } from './github.mjs'

const official = 'satorusaka/haku-extension-catalog'
/** Extensions that come with Haku. */
const builtIn = ['Haku', 'Home Assistant', 'Immich', 'Open-Meteo', 'Weather', 'Calendar', 'Feeds']
const licenses = new Set(['0BSD', 'AGPL-3.0', 'Apache-2.0', 'Artistic-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'BSL-1.0', 'CC0-1.0', 'EPL-2.0', 'EUPL-1.2', 'GPL-2.0', 'GPL-3.0', 'ISC',
  'LGPL-2.1', 'LGPL-3.0', 'MIT', 'MIT-0', 'MPL-2.0', 'Unlicense', 'Zlib'])
const manifestLimit = 32 * 1024, fileLimit = 8 * 1024 * 1024
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

/** `owner/name` from what someone typed, or undefined. */
export function repositoryFrom(text) {
  const [, name] = /^(?:https:\/\/github\.com\/)?([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(text.trim()) ?? []
  return name && isRepository(name.toLowerCase()) ? name.toLowerCase() : undefined
}

/** The commit a tag points at, following annotated tags. */
export async function tagCommit(repository, version, github = realGitHub) {
  let object = (await github.api(`/repos/${repository}/git/ref/tags/v${version}`))?.object
  for (let depth = 0; object?.type === 'tag' && depth < 4; depth++) object = (await github.api(`/repos/${repository}/git/tags/${object.sha}`))?.object
  return object?.type === 'commit' ? object.sha : undefined
}

/** The newest published release that isn't a pre-release. */
export async function newestVersion(repository, github = realGitHub) {
  const releases = await github.api(`/repos/${repository}/releases?per_page=30`) ?? []
  return releases.filter(item => !item.draft && !item.prerelease && item.tag_name.startsWith('v')).map(item => item.tag_name.slice(1)).filter(isVersion).sort(compareVersions).at(-1)
}

export async function manifestAt(repository, commit, github = realGitHub) {
  const bytes = await github.file(repository, commit, 'haku-extension.json', manifestLimit)
  try {
    const manifest = bytes && JSON.parse(bytes.toString('utf8'))
    return manifest && typeof manifest === 'object' ? { manifest, digest: sha256(bytes) } : undefined
  } catch { return undefined }
}

/** Ids and names the official catalog has. Fails when it can't be read, so a taken one never slips through. */
export async function officialExtensions(github = realGitHub) {
  const file = await github.file(official, 'HEAD', 'haku-catalog.json', 1024 * 1024)
  if (!file) throw new Error('The official catalog can’t be read.')
  return Promise.all(JSON.parse(file.toString('utf8')).repositories.map(async ({ repository, title, commit }) => {
    const found = await manifestAt(repository, commit, github)
    if (!found) throw new Error(`${repository} in the official catalog can’t be read.`)
    return { repository, title, id: found.manifest.id }
  }))
}

/**
 * Checks a repository's release: its newest, or `version`. Answers with what is wrong, each as one sentence for the
 * author, and the release's entry, manifest and access when it could be read.
 */
export async function checkRelease(repository, { entries, taken, version, github = realGitHub }) {
  const problems = []
  const about = await github.api(`/repos/${repository}`)
  if (!about || about.private) return { problems: ['The repository isn’t public, or doesn’t exist.'] }
  if (about.full_name.toLowerCase() !== repository) return { problems: [`The repository moved to ${about.full_name}. Use that address.`] }
  if (about.archived) problems.push('The repository is archived.')
  if (!about.has_issues) problems.push('Turn on Issues in the repository. Haku sends people there for help.')
  if (!licenses.has(about.license?.spdx_id)) problems.push('GitHub finds no open source license. Add a LICENSE file, such as MIT.')
  version ??= await newestVersion(repository, github)
  if (!version) return { problems: [...problems, 'Publish a release on GitHub with a tag such as v1.0.0.'] }
  const commit = await tagCommit(repository, version, github)
  if (!commit) return { problems: [...problems, `The tag v${version} doesn’t point at a commit.`] }
  const found = await manifestAt(repository, commit, github)
  if (!found) return { problems: [...problems, `v${version} has no haku-extension.json that can be read. Run haku build and commit what it writes.`] }

  const { manifest, digest } = found
  const { id, title, description } = manifest
  if (manifest.repository !== repository) problems.push(`haku-extension.json names the repository ${manifest.repository}, not ${repository}.`)
  if (manifest.version !== version) problems.push(`haku-extension.json says version ${manifest.version}, but the tag is v${version}.`)
  if (!isId(id)) problems.push('The id isn’t allowed.')
  else if (id.startsWith('haku.') || id.startsWith('haku-')) problems.push('Ids that start with haku are for extensions that come with Haku.')
  if (!isLine(title, 120)) problems.push('The title is missing or too long.')
  if (!isLine(description, 160)) problems.push('Add a description of up to 160 characters.')
  if (!manifest.icon && !manifest.iconFile) problems.push('Add an icon.')
  const others = [...taken, ...entries.map(({ entry }) => entry)].filter(item => item.repository !== repository)
  const sameId = others.find(item => item.id === id)
  if (sameId) problems.push(`${sameId.repository} already has the id ${id}.`)
  if (typeof title === 'string' && (builtIn.some(name => sameName(name) === sameName(title)) || others.some(item => sameName(item.title) === sameName(title)))) problems.push(`Another extension is already called ${title}.`)
  if (taken.some(item => item.repository === repository)) problems.push('This extension is in the official catalog.')

  // `haku verify` checks the whole manifest later. Here one that isn't shaped like a manifest only has to be refused.
  let files, lines
  try {
    files = [...manifest.widgets ?? [], ...manifest.capabilities ?? [], ...manifest.runtime ? [manifest.runtime.module] : [], ...manifest.iconFile ? [manifest.iconFile] : []].map(({ path, sha256 }) => ({ path, sha256 }))
    lines = accessLines(manifest)
  } catch { return { problems: [...problems, 'haku-extension.json isn’t one that haku build writes.'] } }
  if (files.length > 200) return { problems: [...problems, 'The release has too many files.'] }
  await Promise.all(files.map(async ({ path, sha256: expected }) => {
    if (typeof path !== 'string' || !/^[a-z0-9][a-z0-9_./-]*$/.test(path) || path.includes('..')) return problems.push('haku-extension.json names a file that isn’t allowed.')
    const bytes = await github.file(repository, commit, path, fileLimit)
    if (!bytes || sha256(bytes) !== expected) problems.push(`${path} is missing, or isn’t the file haku-extension.json describes. Run haku build and commit what it writes.`)
  }))
  return { problems, manifest, lines, release: { repository, id, title, author: repository.split('/')[0], description, version, commit, manifestDigest: digest } }
}
