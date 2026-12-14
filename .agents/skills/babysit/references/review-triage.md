# Review triage

How to decide on any review finding, whether from a human or an automated reviewer. Bots come and go; triage from the codebase and contracts, never from bot identity.

## Every finding

1. Read the code it points at, and its callers, before deciding.
2. Check the claim against the current `HEAD` (a later commit may already have fixed it, or line numbers may have shifted).
3. Reproduce when possible with a failing unit test, integration fixture, or live run.
4. Decide: **fix**, **dismiss with a disproof**, or **escalate**.

## Fix

A plausible defect in code this PR adds or changes (wrong behavior, invariant/security break, race condition, broken contract). Fix it with a test that fails without the fix, reply with the commit SHA, and resolve.

## Dismiss with a disproof

Reply with the concrete fact that disproves the claim, then resolve. Common disproof shapes:

- **Pre-existing.** `git blame` or `git log -L` shows the flagged lines predate this branch. If cheap and real, note a follow-up rather than widening PR scope.
- **Misread library semantics.** Cite the framework/library docs or source proving the actual contract.
- **Already guaranteed.** Name the shared validator, type/union, closed schema, or middleware earlier in the call chain that makes the case impossible.
- **Intentional tradeoff.** Point to the PR body, ADR, or `GEMINI.md` / `AGENTS.md` rule documenting the tradeoff.
- **Tool rule contradicts repo rule.** Cite the project rule that takes precedence.

## Escalate, never dismiss alone

Do not silently dismiss findings touching security invariants (auth/authz, secret handling, input sanitization, escaping), public API contracts, database/wire schemas, release/deploy config, or CI gating. Either fix them cleanly or reply with options, leave the thread unresolved, and list it in the handoff.

## Stop the loop

A reviewer that answers each fix with an ever-narrower edge case inside the same function is hardening a heuristic rather than finding real bugs. After two rounds on the same function, reply that remaining speculative cases are out of scope and note them in the handoff.

## Patterns reviewers keep catching

Check these during self-review before opening the PR:

1. Deadline / timeout math: an almost-expired budget skipping work that would succeed, or an expired timer accepting stale/empty state.
2. Error-code masking: mapping an infrastructure outage, timeout, or auth error onto the wrong domain error code.
3. Secrets or PII reaching logs, artifacts, exports, error messages, or telemetry beyond redaction boundaries.
4. Cache key mismatches: keys or memo entries ignoring launch flags, permissions, locale, tenant ID, or URL normalization.
5. In-page / untrusted boundary assumptions: trusting DOM globals, `instanceof` across realms, or client-supplied DTO fields without schema validation.
6. Hidden nodes, disabled options, or soft-deleted records leaking into queries, counts, or UI lists.
7. String & encoding edges: substring vs exact ID match (`Row 12` vs `Row 120`), whitespace-only strings, Unicode slicing, BOMs, path separators on Windows vs POSIX.
8. Retries & reruns: retry loops dropping prior state, double-billing side effects without idempotency keys, or re-runs overwriting earlier evidence.
9. Schema / boundary skew: code accepting values the API/wire/Zod/DB schema rejects, or vice versa.
10. Resource & process lifecycle: leaked timers, event listeners, WebGL/Audio handles, DB connections, or orphan child processes on failure/teardown.
11. Platform assumptions: macOS/Linux-only shell syntax, case-sensitive path assumptions, or POSIX symlinks failing on Windows.
12. CI path-filter gaps: adding a new build input, package, or dependency outside CI workflow triggers/filters.
13. Layering / boundary leaks: pure domain/sim modules importing UI, browser globals, framework clients, or infrastructure drivers.
14. Codemod / rename collateral: bulk-renaming a local symbol and accidentally rewriting an identically named external library method/prop.
15. Negative-only security tests: asserting `"secret not present"` passes even if the entire output is empty; assert the expected redacted/valid output is present first.

## Keeping this list useful

When the same pattern gets caught twice in reviews, promote it into a linter rule, type constraint, or contract test rather than relying on prose reminders.
