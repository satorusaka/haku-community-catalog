// Reads public repositories. The token goes only to GitHub's API, never with a file.
const token = process.env.GITHUB_TOKEN

async function get(url, api) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'haku-community-catalog', ...api && { accept: 'application/vnd.github+json', ...token && { authorization: `Bearer ${token}` } } },
    signal: AbortSignal.timeout(30_000),
  })
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}

export const github = {
  async api(path) {
    return (await get('https://api.github.com' + path, true))?.json()
  },
  /** A file at a commit, or undefined when there is none or it is over `limit` bytes. */
  async file(repository, ref, path, limit) {
    const response = await get(`https://raw.githubusercontent.com/${repository}/${ref}/${path}`, false)
    if (!response) return undefined
    const parts = []
    let size = 0
    for await (const part of response.body) {
      size += part.length
      if (size > limit) return undefined
      parts.push(part)
    }
    return Buffer.concat(parts)
  },
}
