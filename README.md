# dsh-commit-craft

**Clean commits, changelogs and PRs from your real diff — in 3 seconds.**

You made a good change. Now you have to write the commit message, the changelog entry and the PR description. Commit Craft reads your *actual* `git diff --cached` and `git log`, then writes all three for you.

- **No config, no API key.** Works offline with your local `git`.
- **Matches your repo's style.** Detects `conventional`, `gitmoji` or `plain` from your last 50 commits.
- **Read-only by default.** It prints messages; it never commits unless you ask with `--yes`.
- **Secret-safe.** A staged `.env`, `.npmrc` or `*secret*` file is reported by name only — its value is hidden.

## Install

```bash
dsh plugin --profile web add dsh-commit-craft
```

## What you get

| Tool | What it does |
| --- | --- |
| `commit_craft` | Reads the staged diff and returns 3 ready-to-use commit messages (concise, with scope, detailed). Subject ≤ 72 chars. |
| `changelog_build` | Turns a git range (default: last tag..HEAD) into a Keep a Changelog entry grouped into Added / Changed / Fixed / Removed / Security with short hashes. `BREAKING CHANGE` is bolded under Changed. |
| `pr_draft` | Drafts a PR title + body with 5 sections: What changed / Why / How to test / Risk / Rollback. |

| Command | Example |
| --- | --- |
| `/commit` | Show 3 commit candidates for staged changes |
| `/commit --yes --pick=A` | Commit candidate A right away (`--style=conventional` optional) |
| `/changelog` | Preview a changelog entry for the last tag..HEAD |
| `/changelog v0.1.0..HEAD --write --version=0.2.0` | Prepend the entry to `CHANGELOG.md` (writes a `.bak` first) |
| `/pr` | Print a PR draft against `main` (`/pr develop` to change base) |

## Example

```
## Commit Craft — style: conventional, 2 file(s), +12/-1
A. feat(money): add parseCurrency and tighten parser filter
   Why: this change is needed for the next step.
   What: add parseCurrency and tighten parser filter.
B. fix(money): add parseCurrency and tighten parser filter (#42)
...
```

## Safety

- Nothing is committed unless you pass `--yes`.
- Writing `CHANGELOG.md` creates `CHANGELOG.md.bak` first.
- Secret-looking staged files are listed by name only: `value hidden`.
- Zero dependencies, no network, no telemetry.

If Commit Craft saved you a review, ⭐ [github.com/liuhange789/dsh-commit-craft](https://github.com/liuhange789/dsh-commit-craft)

MIT © liuhange