---
name: writing-pr
description: Use when writing or editing a pull request title or body, and after every push to a branch that has an open PR (a fix, a review change, a behavior-changing rebase, or a new measurement) to keep the PR description aligned with the head commit.
metadata:
  internal: true
---

# Writing a PR title and body

The PR body is the source of truth for the change. A reviewer reads it before the diff and should finish it knowing what changed, why, how it works, and what proves it. The diff then confirms what the body already said.

## Source of truth

- The body describes the head commit, always. Any push that changes behavior, API, scope, or a measured number updates the body in the same step (`gh pr edit --body-file`), before replying on any review thread.
- The body covers everything the diff does and claims nothing else. A behavior change skipped by the body, or a claim the diff does not back, is a defect.
- Evidence comes from the current head. When a push invalidates output, benchmarks, or recordings, capture them again or remove the stale evidence.
- Nothing a reviewer needs lives only in a review thread, a commit message, or chat. Fold review decisions into the body.
- Run the [unslop](../unslop/SKILL.md) pass on the first draft and every edit before posting.

## After every push to an open PR

Applies to every push (review fix, follow-up, babysit round, or conflict rebase):

1. Fetch the current body: `body=$(mktemp) && gh pr view --json body -q .body > "$body"` (skip if the branch has no open PR).
2. Read the body against `git diff <previous head>..HEAD`, section by section:
   - `## What`: still matches what a user or caller meets (flags, options, defaults, dropped scope)?
   - `## Why`: still accurate if the approach changed?
   - `## How it works`: add steps for new moving parts, delete steps for removed code, update file/line references.
   - `## Verified`: refresh or remove any output, benchmark, or screenshot made stale by the push. Never keep evidence from an older head.
   - Title: still names the outcome (add `!` if breaking).
3. Run [unslop](../unslop/SKILL.md) on changed sentences and affected neighbors.
4. Update the PR (`gh pr edit <pr> --body-file "$body"`, adding `--attach` on `gh` 2.99+ when attaching media) before replying on review threads.
5. If the push only fixed a typo, lint nit, or test tweak not described in the body, leave the body alone. Do not append an "Updates" changelog.

## Title

- Use Conventional Commits if the repository uses them (e.g. `fix(api): prevent duplicate webhook dispatch`). Mark breaking changes with `!`.
- Name the outcome, not the activity (`"persist session token across page reload"`, not `"auth changes"`).
- Append an issue/ticket ID at the end only when the repository's workflow links PRs to an issue tracker (never invent an ID).

## Body

Follow the repository's `.github/PULL_REQUEST_TEMPLATE.md` if one exists; otherwise keep these sections in order and concise:

### `## What`

The change as a user or caller experiences it, in 1–3 sentences or bullets. Name concrete nouns: CLI flags, functions, routes, error codes, UI elements. Include a minimal usage snippet for public API changes.

### `## Why`

The bug, user request, or bottleneck and what this change does about it. Link the issue under `## Issue` instead of retelling it.

### `## How it works`

Numbered steps a reviewer can follow in execution order (or reading order for refactors):

- One step per moving part, with exact `file:line` references instead of paraphrasing code.
- Note what old behavior a step replaces when relevant.
- Add a Mermaid diagram at the top for non-trivial control flow, state transitions, or architecture changes.
- Name rejected alternatives in one line when a reviewer would otherwise ask why.
- Keep it scoped to the diff. If it needs more than ~8 steps, consider whether the PR should be split.

### `## Issue`

`Fixes #123` (or `Refs #123`) when applicable. Omit if not tied to an issue.

### `## Verified`

Runtime proof beyond what unit CI already checks:

- Start with `Ran it locally: yes` or `Ran it locally: no - <reason>` (e.g. docs-only, CI-only hardware).
- State the surface tested (web, mobile, API, CLI), exact command, and trimmed output in a fenced `text` block.
- Include targeted proof matching the change:
  - **Bug fix:** side-by-side failure before fix vs passing output after fix.
  - **Performance claim:** measured base-vs-head table.
  - **UI / visual change:** before/after screenshots or video recording of the target state.
- With `gh` 2.99+, attach local images/videos via `--attach`; on older `gh`, upload in the browser or note where local media lives.

## Leave out

- Generic "I ran lint/tests" filler when CI already reports it; put runtime/surface behavior under `## Verified`.
- Intermediate history (dead tries, mid-branch refactors that were later replaced).
- Line-by-line narration of the diff.
- Unrequested checklists or promotional language (check against [unslop](../unslop/SKILL.md)).

## Template example

````markdown
## What

Debounces file-watcher saves for 50 ms and keys queued test runs by file path so saving a test and its page object together triggers one run instead of two.

## Why

Simultaneous editor saves queued duplicate runs whose summary output overwrote the first run.

## How it works

1. Batch incoming watch events in a 50 ms window (`src/watch/queue.ts:31`) instead of scheduling immediately per event.
2. Deduplicate queued files by path (`src/watch/schedule.ts:58`).
3. Clear the reporter summary only when a run starts (`src/reporters/list.ts:140`).

## Issue

Fixes #123

## Verified

Ran it locally: yes

- CLI watch surface: `npm test -- --watch`, saved test + page object together; observed 1 run instead of 2.
````
