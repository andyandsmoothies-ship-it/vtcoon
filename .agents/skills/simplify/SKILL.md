---
name: simplify
description: "Ruthlessly cut LOC and branches by 2-4x using discriminated unions, lookup tables, dead-branch removal, and strict AI linting without changing runtime behavior."
disable-model-invocation: true
---

Run a **Subtraction Pass** on the largest, highest-branch modules in the workspace. Preserve 100% runtime behavior (Pure-Move Quarantine).

## Steps

1. **Measure bloat first.** Rank source files by line count and branch density (`if`, `switch`, `?`, `&&`, `||`) and pick the top 2 to 4 offenders. Check for tests that inspect private fields (`git grep "Reflect\.get" tests/`) before renaming internal state.

2. **Apply the four structural cuts:**
   - **Collapse parallel arrays and loops** into one `Discriminated Union` with a single exhaustive `switch` handler.
   - **Replace branch chains and nested ternaries** with strictly typed `Record<Union, Spec>` lookup tables so `tsc` catches missing cases at compile time.
   - **Delete dead branches and unused abstractions** (fields never populated, pass-through wrappers, duplicate fetch/cleanup/prune loops).
   - **Deduplicate lifecycle flows** (shared launch, restore, teardown, and listener-cleanup helpers).

3. **Ratchet automated guardrails.** Once a module is clean, lock the gains in `.oxlintrc.json` (for example, add cleaned files to the `unicorn/no-nested-ternary: "error"` override) or `tsconfig.json` instead of adding prose rules.

4. **Verify empirically before handoff:**
   - Run the fast prefilter (`node scripts/fast_prefilter.mjs`) synchronously as its own command.
   - Run the test suite (`npm test`) and determinism check (`node scripts/verify_determinism.mjs` if sim/content changed).
   - Run production build and asset budgets (`pnpm run build` + `node scripts/check_budgets.mjs`).
   - Report exact before/after LOC, bundle size delta, and any visual/audio behavior not covered by automated tests.
