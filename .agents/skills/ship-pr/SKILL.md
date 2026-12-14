---
name: ship-pr
description: Take finished work to a clean PR ready for human review - checks, runtime verification against built output, fresh-context self-review, PR drafting, and review-thread babysitting. Use whenever asked to prepare, ship, open, or submit a PR, or when implementation is done and the next step is review.
metadata:
  internal: true
---

# Ship a PR

Opening a PR is not the finish line. The finish line is a change that passes every repo gate, is verified against built artifacts, survived a fresh-context self-review, has an accurate description, and has CI/review feedback cleared so a human reviewer only spends time on judgment.

Run every applicable step. If a step cannot run, state which one and why in the handoff instead of skipping it quietly.

> **Git / Push Policy Guard:** Before running `git commit`, `git push`, or `gh pr create`, check the repository's rules (`GEMINI.md`, `AGENTS.md`, `.agents/rules/`). If the repository forbids AI-driven commits or pushes, complete Steps 1–3, draft the PR title and body via [writing-pr](../writing-pr/SKILL.md), and stop cleanly for the human to commit and push.

## 1. Checks

Read the repository's `AGENTS.md` / `GEMINI.md` / `package.json` (or Makefile/project config) and run its full verification gate:

- Typecheck, linter, unit/contract tests, and production build.
- Repo-specific structural gates (e.g. scope check, bundle/asset budgets, schema/migration validation, OpenAPI/SDK types, docs/skill sync when user-facing behavior changed).

Fix everything that fails before moving on.

## 2. Verify

Prove the change against the **built output** on the real surface it touches (web UI, API endpoint, mobile build, CLI binary) using the project's local `verify-*` skill, [e2e](../e2e/SKILL.md), or [verification-before-completion](../verification-before-completion/SKILL.md).

- For bug fixes, confirm the regression test fails without the fix (or against base) and passes with it.
- Exercise at least one failure path and verify persistent side effects (DB rows, written files, network calls), not only happy-path screenshots.
- Keep trimmed CLI output, benchmarks, or screenshots ready for `## Verified`.

## 3. Self-review in a fresh context

The agent that wrote the change does not get to grade its own homework. Spawn a reviewer with no memory of the implementation conversation (a subagent or fresh session) and pass it [references/review-prompt.md](references/review-prompt.md) with `<base>` filled in.

- Fix every `critical` and `important` finding you agree with, then re-run Steps 1 and 2 for everything the fixes touched.
- For any finding you reject, keep a concrete one-line disproof for the handoff.
- If no subagent can be spawned, re-read the entire diff cold against the same prompt yourself and disclose that in the handoff.

## 4. Commit, draft, and open

- Ensure the branch is based on up-to-date `origin/<base>` (`main` or repo default).
- Draft the PR title and body with [writing-pr](../writing-pr/SKILL.md): `## What`, `## Why`, `## How it works`, `## Verified`.
- Verify every claim against `git diff --stat origin/<base>...HEAD` and run [unslop](../unslop/SKILL.md) on the title and body.
- Only if repository policy permits AI git/PR actions: commit, push, and run `gh pr create --base <base> --title ... --body-file <file>` (with `--attach <media>` on `gh` 2.99+ when media exists).

## 5. Babysit (if PR is open)

Once a PR is open, hand it to [babysit](../babysit/SKILL.md) until checks are green, conflicts are resolved, and review threads are handled.

## Handoff

Report concisely:

- PR URL (or branch + saved PR draft path if human handles git/push) and check/label state
- How it was verified (surface, exact command, observed result, media/evidence paths)
- Findings fixed vs dismissed (with disproof) from Step 3 / review
- Anything awaiting human judgment: escalated threads, unverified surfaces/blockers, or out-of-scope follow-ups
