// What a release may reach, from its manifest, and whether a newer one asks for more. Haku tells the Owner about new
// access in its own words; here anything that might be more waits for a person, fields made later included.
import { code, plain } from './text.mjs'

/** Parts of the manifest's `runtime` that give no access. */
const harmless = new Set(['module', 'refreshSeconds', 'live', 'storageVersion', 'history', 'calendar'])
const defaultStorage = 1024 * 1024

export function access(manifest) {
  const { runtime, connection } = manifest
  if (!runtime) return {}
  return { code: true, household: connection?.household === true, ...runtime, storageBytes: runtime.storageBytes ?? defaultStorage }
}

/** Whether everything in `after` is already in `before`. Only an author's reason, a `purpose` text, may differ. */
function covers(before, after) {
  if (after === undefined || after === null || after === false) return true
  if (Array.isArray(after)) return after.every(item => Array.isArray(before) && before.some(old => covers(old, item)))
  if (typeof after === 'object') {
    return Boolean(before) && typeof before === 'object' && Object.entries(after).every(([key, value]) => (key === 'purpose' && typeof value === 'string') || covers(before[key], value))
  }
  return before === after
}

/** The kinds of access `after` has beyond `before`, by their name in the manifest. Empty when it asks for nothing new. */
export function newAccess(before, after) {
  const old = access(before), next = access(after)
  return Object.keys(next).filter(key => !harmless.has(key) && !(key === 'storageBytes' ? next[key] <= (old[key] ?? 0) : covers(old[key], next[key])))
}

/** For the person who looks: every address, device and permission, with the author's reason. */
export function accessLines({ runtime }) {
  if (!runtime) return ['Runs no code.']
  const why = purpose => purpose ? `: ${plain(purpose)}` : ' (**no reason given**)'
  const known = new Set([...harmless, 'network', 'local', 'addresses', 'location', 'sendTo', 'storageBytes', 'actions'])
  return [
    ...(runtime.network ?? []).map(item => `Connects to ${code(item.host)}${why(item.purpose)}`),
    ...(runtime.local ?? []).map(item => `Connects to a device the Owner enters in ${code(item.setting)}${why(item.purpose)}`),
    ...(runtime.addresses ?? []).map(item => `Connects to addresses the Owner enters in ${code(item.setting)}${why(item.purpose)}`),
    ...(runtime.location ? [`Uses the household’s ${plain(runtime.location.precision)} location${why(runtime.location.purpose)}`] : []),
    ...Object.entries(runtime.sendTo ?? {}).map(([key, hosts]) => `Sends the secret ${code(key)} to ${hosts.map(code).join(', ')}`),
    ...(runtime.actions ? ['Has controls'] : []),
    ...Object.entries(runtime).filter(([key, value]) => !known.has(key) && value && !(Array.isArray(value) && !value.length)).map(([key, value]) => `${code(key)}: ${code(JSON.stringify(value))}`),
  ]
}
