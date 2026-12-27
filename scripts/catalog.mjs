// The catalog's own files: one entry per extension, the blocked list, and the index Haku reads.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export const root = fileURLToPath(new URL('..', import.meta.url))
export const indexFile = 'haku-community.json'
const limits = { extensions: 500, bytes: 512 * 1024 }

const repository = /^[a-z0-9](?:[a-z0-9-]{0,38})\/[a-z0-9][a-z0-9_.-]{0,99}$/
const version = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const id = /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/
const day = /^\d{4}-\d\d-\d\d$/
const line = max => value => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\p{Cc}\p{Cs}]/u.test(value)
const matches = pattern => value => typeof value === 'string' && pattern.test(value)

/** What each field of an entry must be. These are the limits Haku reads the index with. */
const fields = {
  repository: matches(repository), id: value => matches(id)(value) && value.length <= 80, title: line(120), author: line(120), description: line(160), version: matches(version),
  commit: matches(/^[a-f0-9]{40}$/), manifestDigest: matches(/^[a-f0-9]{64}$/), added: matches(day),
}
const blockFields = { repository: matches(repository), versions: value => Array.isArray(value) && value.length > 0 && value.length <= 100 && value.every(matches(version)), reason: line(160) }

export const isRepository = matches(repository)
export const isVersion = matches(version)
export const isId = fields.id
export const isLine = (value, max) => line(max)(value)
/** Numbers only, so 1.10.0 is newer than 1.9.0. */
export const compareVersions = (a, b) => a.split('.').map(Number).reduce((order, part, index) => order || part - Number(b.split('.')[index]), 0)
export const entryFile = name => `extensions/${name.replace('/', '--')}.json`
/** Two titles people would read as the same. */
export const sameName = title => title.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export async function readCatalog(folder = root) {
  const names = (await readdir(path.join(folder, 'extensions'))).filter(name => name.endsWith('.json')).sort()
  const entries = await Promise.all(names.map(async name => ({ file: `extensions/${name}`, entry: JSON.parse(await readFile(path.join(folder, 'extensions', name), 'utf8')) })))
  return { entries, blocked: JSON.parse(await readFile(path.join(folder, 'blocked.json'), 'utf8')) }
}

/** What is wrong with the catalog's files, in words. */
export function catalogProblems({ entries, blocked }) {
  const problems = []
  for (const { file, entry } of entries) {
    for (const [name, valid] of Object.entries(fields)) if (!valid(entry[name])) problems.push(`${file}: ${name} is missing or not allowed.`)
    for (const name of Object.keys(entry)) if (!Object.hasOwn(fields, name) && name !== 'withdrawn') problems.push(`${file}: ${name} isn't a field.`)
    if ('withdrawn' in entry && !matches(day)(entry.withdrawn)) problems.push(`${file}: withdrawn must be a date, such as 2026-12-27.`)
    if (typeof entry.repository === 'string' && file !== entryFile(entry.repository)) problems.push(`${file}: name this file ${entryFile(entry.repository)}.`)
  }
  for (const [name, key] of [['id', entry => entry.id], ['title', entry => sameName(entry.title ?? '')]]) {
    const seen = new Map()
    for (const { file, entry } of entries) {
      if (seen.has(key(entry))) problems.push(`${file}: ${seen.get(key(entry))} already has this ${name}.`)
      else seen.set(key(entry), file)
    }
  }
  for (const [index, block] of blocked.entries()) {
    for (const [name, valid] of Object.entries(blockFields)) if (!(name === 'versions' && !('versions' in block)) && !valid(block[name])) problems.push(`blocked.json: ${name} of entry ${index + 1} is missing or not allowed.`)
    for (const name of Object.keys(block)) if (!Object.hasOwn(blockFields, name)) problems.push(`blocked.json: ${name} of entry ${index + 1} isn't a field.`)
  }
  if (blocked.length > limits.extensions) problems.push(`blocked.json: Haku reads ${limits.extensions} at most.`)
  if (entries.length > limits.extensions) problems.push(`Haku reads ${limits.extensions} extensions at most.`)
  if (Buffer.byteLength(indexText({ entries, blocked })) > limits.bytes) problems.push(`${indexFile} would be over ${limits.bytes / 1024} KB.`)
  return problems
}

/** The index: every extension that isn't withdrawn, by title, and what is blocked. */
export function indexText({ entries, blocked }) {
  const extensions = entries.map(({ entry }) => entry).filter(entry => !entry.withdrawn)
    .sort((a, b) => String(a.title).localeCompare(String(b.title), 'en') || String(a.repository).localeCompare(String(b.repository), 'en'))
  return JSON.stringify({ formatVersion: 1, extensions, blocked }, null, 2) + '\n'
}

export const writeEntry = (entry, folder = root) => writeFile(path.join(folder, entryFile(entry.repository)), JSON.stringify(entry, null, 2) + '\n')

export async function writeIndex(folder = root) {
  const catalog = await readCatalog(folder)
  const problems = catalogProblems(catalog)
  if (problems.length) throw new Error(problems.join('\n'))
  await writeFile(path.join(folder, indexFile), indexText(catalog))
}
