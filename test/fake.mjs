import { createHash } from 'node:crypto'
export const sha256 = text => createHash('sha256').update(text).digest('hex')
export const sha = text => sha256(text).slice(0, 40)

export const buses = (changes = {}) => ({
  formatVersion: 1, id: 'jo.buses', title: 'Buses', description: 'Next buses.', icon: 'directions_bus', repository: 'jo/haku-buses', version: '1.0.0',
  widgets: [], runtime: { module: { path: 'runtime/main.js', sha256: sha256('code') }, network: [{ host: 'api.example.com', purpose: 'Reads bus times.' }] }, ...changes,
})

/** A GitHub with these repositories: `{ 'jo/haku-buses': { releases: { '1.0.0': manifest }, about, files } }`. */
export function fakeGitHub(repositories) {
  return {
    async api(path) {
      const [, , owner, name, ...rest] = path.split('?')[0].split('/')
      const repository = `${owner}/${name}`, found = repositories[repository]
      if (!found) return undefined
      if (!rest.length) return { full_name: repository, private: false, archived: false, has_issues: true, license: { spdx_id: 'MIT' }, ...found.about }
      if (rest[0] === 'releases') return Object.keys(found.releases).map(version => ({ tag_name: `v${version}`, draft: false, prerelease: false }))
      const version = rest.at(-1).slice(1)
      return found.releases[version] && { object: { type: 'commit', sha: found.moved === version ? sha('moved') : sha(repository + version) } }
    },
    async file(repository, commit, path) {
      const { releases, files = { 'runtime/main.js': 'code' } } = repositories[repository]
      const version = Object.keys(releases).find(version => sha(repository + version) === commit)
      const text = path === 'haku-extension.json' ? JSON.stringify(releases[version]) : files[path]
      return text === undefined ? undefined : Buffer.from(text)
    },
  }
}

export const entryOf = (manifest, changes = {}) => ({
  repository: manifest.repository, id: manifest.id, title: manifest.title, author: manifest.repository.split('/')[0], description: manifest.description, version: manifest.version,
  commit: sha(manifest.repository + manifest.version), manifestDigest: sha256(JSON.stringify(manifest)), added: '2026-12-27', ...changes,
})
export const catalogOf = (...entries) => ({ entries: entries.map(entry => ({ file: `extensions/${entry.repository.replace('/', '--')}.json`, entry })), blocked: [] })
