// What the workflows change on GitHub, as github-actions. Runs only in jobs that never run an author's code.
import { execFileSync } from 'node:child_process'
import { catalogProblems, entryFile, readCatalog, root, writeEntry } from './catalog.mjs'

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()

async function api(method, path, body) {
  const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000),
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'user-agent': 'haku-community-catalog' },
  })
  if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}: ${(await response.text()).slice(0, 300)}`)
  return response.json()
}

async function pages(path, list = data => data) {
  const all = []
  for (let page = 1; ; page++) {
    const items = list(await api('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`))
    all.push(...items)
    if (items.length < 100) return all
  }
}

function commit(message) {
  git('add', '-A')
  if (!git('status', '--porcelain')) return false
  git('-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-m', message)
  return true
}

/** Commits what changed to main, if anything did. */
export function pushMain(message) {
  if (commit(message)) git('push', 'origin', 'HEAD:main')
}

/**
 * Opens a pull request that changes one entry, or brings the open one up to date. Answers with its address. With `once`,
 * one that was closed isn't opened again under the same title.
 */
export async function openPullRequest({ branch, title, body, entry, once = false }) {
  const [open, ...closed] = await pullRequests(branch)
  if (once && open?.state !== 'open' && [open, ...closed].some(item => item?.title === title)) return undefined
  git('switch', '--force-create', branch)
  try {
    await writeEntry(entry)
    const problems = catalogProblems(await readCatalog())
    if (problems.length) throw new Error(problems.join('\n'))
    const changed = commit(title)
    // Asked again with nothing new: leave the pull request alone, because someone may be reading it.
    if (open?.state === 'open' && open.title === title && sameEntry(branch, entry)) return open.html_url
    if (changed) git('push', '--force', 'origin', branch)
    if (open?.state === 'open') return (await api('PATCH', `/pulls/${open.number}`, { title, body })).html_url
    return (await api('POST', '/pulls', { title, body, head: branch, base: 'main' })).html_url
  } finally { git('switch', '--force', '-') }
}

/** A branch's pull requests, an open one first. */
const pullRequests = async branch => (await api('GET', `/pulls?state=all&per_page=100&head=${process.env.GITHUB_REPOSITORY_OWNER}:${encodeURIComponent(branch)}`))
  .sort((a, b) => Number(b.state === 'open') - Number(a.state === 'open'))

/** Whether the branch on GitHub already has this entry. */
function sameEntry(branch, entry) {
  try {
    git('fetch', 'origin', branch)
    return git('diff', '--name-only', 'FETCH_HEAD', 'HEAD', '--', entryFile(entry.repository)) === ''
  } catch { return false }
}

/** Opens an issue once: the same title isn't opened again, even after it was closed. */
export async function openIssue({ title, body }) {
  const issues = await pages('/issues?state=all&labels=problem')
  if (!issues.some(issue => issue.title === title)) await api('POST', '/issues', { title, body, labels: ['problem'] })
}

export const comment = (issue, body) => api('POST', `/issues/${issue}/comments`, { body })

/** How `haku verify` ended for each repository in this run. GitHub says so, not the job, which ran the author's code. */
export async function verifyResults() {
  const jobs = await pages(`/actions/runs/${process.env.GITHUB_RUN_ID}/jobs`, data => data.jobs)
  return new Map(jobs.filter(job => job.name.startsWith('Verify ')).map(job => [job.name.slice('Verify '.length), job.conclusion]))
}
