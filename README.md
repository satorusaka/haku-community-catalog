# Haku community catalog

Extensions for [Haku](https://github.com/satorusaka/haku) made by the community. People see them in Studio, on **Extensions > Discover**, after they turn the community catalog on.

Haku's own extensions are in the [official catalog](https://github.com/satorusaka/haku-extension-catalog).

## Submit an extension

1. Publish your extension in a public GitHub repository, with a release tagged like `v1.0.0`.
2. Run `haku verify` in it. It must pass.
3. [Submit it](https://github.com/satorusaka/haku-community-catalog/issues/new?template=submit.yml) with the repository's address.

The checks answer on your issue in a few minutes. When something is wrong, fix it and edit the issue to check again. Then a person looks at it once, and it's listed.

## Rules for authors

The automatic checks look for:

- A public repository with Issues turned on, and an open source license GitHub recognizes, such as MIT.
- A published release that isn't a pre-release, with a tag such as `v1.0.0` and the files `haku build` writes.
- A committed `package-lock.json`, and a passing `haku verify`.
- A description of up to 160 characters, and an icon.
- An id and a name that no other extension has, here or in the official catalog.

The person who looks checks that:

- It does what it says.
- Every address, device and permission has a reason that someone who doesn't write code understands.
- It doesn't pretend to be someone else's. When it isn't made by the service it's for, say so in its README.

Not allowed: ads, tracking, collecting what people don't expect, asking for keys it doesn't need, and code that hides what it does.

After it's listed, keep answering issues in your repository, and never move or delete a release's tag.

## New releases

Nothing to do. A nightly job finds your new release, runs the same checks and offers it to everyone.

- A release that asks for more, such as a new address, waits until a person has looked at it. So does a new name.
- When a check fails, an issue here tells you. The release before it stays listed.

## Leaving the catalog

[Open an issue](https://github.com/satorusaka/haku-community-catalog/issues/new?template=report.yml) to withdraw your extension. It's no longer offered, and people who have it keep it.

A harmful release is blocked instead. Haku stops its code everywhere within about an hour of the block and shows why. People keep their settings and widgets, and lifting the block or a fixed release brings them back.

[Report an extension](https://github.com/satorusaka/haku-community-catalog/issues/new?template=report.yml) that is harmful or isn't what it says.

## For maintainers

`haku-community.json` is the file Haku reads. A job writes it, so never edit it. Change these:

| To | Do |
| --- | --- |
| List an extension or allow an update | Merge its pull request |
| Turn an update down | Close its pull request. That version isn't proposed again |
| Withdraw | Add `"withdrawn": "2026-12-27"` to its file in `extensions/` |
| Block | Add `{ "repository": "owner/name", "versions": ["1.2.0"], "reason": "…" }` to `blocked.json`. Leave `versions` out to block every version. Owners read the reason, up to 160 characters |

- `haku verify` runs the author's own code, so a pass shows that a release works, not that it's honest. That is why it runs in a job that can't change anything, and why a person reads what the extension may reach.
- **Settings > Actions > General** needs **Allow GitHub Actions to create and approve pull requests**, and `main` must accept pushes from GitHub Actions.
- The labels `submission`, `report` and `problem` must exist.
- GitHub turns the nightly job off after 60 days without a commit. Turn it on again under **Actions**.

Run the tests with `node --test`, on Node 24 or later. `ISSUE_BODY="$(cat issue.md)" node scripts/submission.mjs check` tries a submission without changing anything.
