// A submitted issue, in two steps with `haku verify` between them. `check` reads the repository without running anything
// from it. `answer` opens the pull request that lists it, or says on the issue what to fix.
//
//   ISSUE_BODY="$(cat issue.md)" node scripts/submission.mjs check
import { appendFile } from 'node:fs/promises'
import { comment, openPullRequest } from './bot.mjs'
import { readCatalog } from './catalog.mjs'
import { checkRelease, officialExtensions, repositoryFrom } from './release.mjs'
import { plain } from './text.mjs'

/** The answer under a heading of an issue form. */
export const answer = (body, heading) => body.replaceAll('\r', '').split(/^### /m).find(part => part.startsWith(heading + '\n'))?.slice(heading.length).trim()

export async function checkSubmission(body, catalog, options = {}) {
  const repository = repositoryFrom(answer(body, 'Repository') ?? '')
  if (!repository) return { problems: ['Give the address of the repository, such as https://github.com/you/haku-buses.'] }
  const listed = catalog.entries.find(({ entry }) => entry.repository === repository)?.entry
  if (listed && !listed.withdrawn) return { problems: ['This extension is already in the catalog. New releases are found every night.'] }
  if (catalog.blocked.some(block => block.repository === repository && !block.versions)) return { problems: ['This extension is blocked.'] }
  return checkRelease(repository, { entries: catalog.entries, taken: options.taken ?? await officialExtensions(options.github), github: options.github })
}

export function proposal({ release, lines }, submitter, issue) {
  const { repository, title, version, commit, author, description } = release
  return [
    `**${plain(title)}** ${version} by ${author}: ${plain(description)}`, '',
    `[Repository](https://github.com/${repository}) · [Files at this release](https://github.com/${repository}/tree/${commit})`, '',
    ...submitter.toLowerCase() === author ? [] : [`⚠️ Submitted by ${submitter}, who isn’t the repository’s owner. Ask the owner first.`, ''],
    '**What it may do**', '', ...lines.map(text => `- ${text}`), '',
    '**Look once**', '',
    '- [ ] It does what it says', '- [ ] Every address and device has a reason that makes sense', '- [ ] Its name, icon and text don’t pretend to be someone else’s', '',
    'The automatic checks passed. Merging lists it.', '', `Closes #${issue}`,
  ].join('\n')
}

export const fixText = problems => `This can’t be listed yet:\n\n${problems.map(text => `- ${plain(text)}`).join('\n')}\n\nFix it, publish a new release if files changed, then edit this issue to check again.`

if (import.meta.main) {
  const [command] = process.argv.slice(2)
  if (command === 'check') {
    const { problems, release, lines } = await checkSubmission(process.env.ISSUE_BODY ?? '', await readCatalog())
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `result=${JSON.stringify({ problems, release, lines })}\nok=${!problems.length}\n${problems.length ? '' : `repository=${release.repository}\ncommit=${release.commit}\n`}`)
    console.log(problems.length ? fixText(problems) : proposal({ release, lines }, process.env.SUBMITTER ?? release.author, process.env.ISSUE_NUMBER ?? 0))
  } else if (command === 'answer') {
    const { ISSUE_NUMBER: issue, SUBMITTER: submitter, VERIFY: verify } = process.env
    const result = JSON.parse(process.env.RESULT)
    if (result.problems.length) await comment(issue, fixText(result.problems))
    else if (verify !== 'success') await comment(issue, fixText(['haku verify found a problem. Run it in your repository to see it.']))
    else {
      const { repository } = result.release
      const url = await openPullRequest({
        branch: `add/${repository.replace('/', '--')}`, title: `Add ${repository}`, body: proposal(result, submitter, issue),
        entry: { ...result.release, added: new Date().toISOString().slice(0, 10) },
      })
      await comment(issue, `The automatic checks passed. A person looks at it next: ${url}`)
    }
  } else throw new Error('Use check or answer.')
}
