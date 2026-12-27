// Checks this repository's own files. `--index` also writes haku-community.json and pushes it.
import { pushMain } from './bot.mjs'
import { catalogProblems, readCatalog, writeIndex } from './catalog.mjs'

const problems = catalogProblems(await readCatalog())
for (const problem of problems) console.error(problem)
if (problems.length) process.exitCode = 1
else if (process.argv.includes('--index')) {
  await writeIndex()
  pushMain('Update the index')
}
