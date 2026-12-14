---
name: test-audit
description: Periodic pruning and quality audit of AI-generated tests. Removes tautologies and duplicate boilerplate while protecting formal/human oracles via mutation probing and single-pass consolidation.
---

# Test Audit & Mutation-Gated Pruning

## When to Use
- Periodically (every ~10–15 slices), when test LOC outgrows production LOC, or after major refactors.
- NEVER run blind cleanup sweeps ("delete useless tests") without the safety locks below.

## Mandatory Safety Locks
1. **Immutable Oracle Guard (`[LOCKED-ORACLE]`)**: NEVER delete, skip, or relax assertions in `tests/formal/**`, golden replay fixtures, or human-curated tests unless explicitly `Superseded / Pivoted` by the user in Plan `§0`.
2. **Mutation-Gated Pruning**: Only prune a test if (a) it matches a Junk Pattern below AND (b) `probe_mutations` + full suite prove removing it leaves `0` survived mutants or uncovered failure modes.
3. **Single-Pass Deletion Consolidation**: NEVER run parallel agents deleting tests independently (Risk: Agent A deletes Guard 1 thinking Guard 2 covers it while Agent B deletes Guard 2). Stage all candidate deletions in **one consolidated diff** and verify with a final full suite + `probe_mutations` pass + 1 reviewer.

## Junk Patterns to Prune (Keep Pure Invariants, Boundaries & Persistent E2E)
- **Implementation Restatement**: Tests mirroring code steps that stay green when conditionals/operators are flipped.
- **Over-Mocked Call-Order Tests**: Tests mocking the unit under test and only asserting `toHaveBeenCalledTimes(...)`.
- **Source-Grepping & Fake-Geometry Shims**: `readFileSync` + `.includes` assertions on `src/`, or hardcoded JSDOM bounding-box shims (prefer pure invariants + persistent regression E2E).
- **Duplicate Partitions & Throwaway Files**: Multiple `it()` blocks testing the exact same equivalence class, or separate boilerplate test files created for `< 50 LOC` Express fixes.
