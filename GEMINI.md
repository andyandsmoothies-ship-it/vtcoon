# AGENTS CONSTITUTION (PROJECT HARNESS)

> Project: **vtcoon** (3D Multiplayer Economic Board Game — React Three Fiber + Node WebSocket)  
> Precedence: Overrides Global `GEMINI.md` on conflict. Do not repeat Global rules here.  
> Language: Harness/code/contracts in concise English; user-facing reports (`docs/reports/**`) and UI copy in Vietnamese.

## 1. MANDATORY MECHANICAL GATES
Run before handoff (details enforced by `.agents/harness.json` and scripts):
1. **Prefilter**: `npm run prefilter` (`tsc --noEmit`, LOC, `lint_slop.mjs`, `lint_ui.mjs`, `check_reason_i18n_parity.mjs`, `audit_ssot_drift.mjs`, `lint_boundaries.mjs`, `check_phantom_deps.mjs`, `check_doc_refs.mjs`, hooks smoke).
2. **Tests & Mutation**: `npm test` + `npm run sentinel -- --ticket <id> --test <test_path>` (for behavioral/economy slices; skip for pure type/barrel refactors).
3. **Build & Asset Hygiene**: `npm run build` + `npm run lint:assets` + `npm run lint:dup`.
4. **Visual & Milestone Evidence**: `npm run capture:visual` (when touching 3D/UI) + `node scripts/check_scope.mjs [plan]` + `node scripts/check_evidence.mjs <ticket>` + `npm run report -- [ID]` (for Track 1).

## 2. PROJECT HARNESS IRON LAWS
Permanent project guardrails that scripts cannot fully verify:
- **Never Commit or Push via AI**: Leave `git commit` and `git push` to the user.
- **3D/Net Architecture & Ephemeral Safety**: Keep client/server boundary clean (no `node:*`/`ws` in client bundles, sockets use dynamic `port: 0`). Model FSM/async lifecycles with Discriminated Unions (zero boolean soup, zero cross-slice enum borrowing), use View-Model twin helpers (`*_visuals.ts` / `*_helpers.ts`), inject platform capabilities via DI, and guard ephemeral gesture/modal flags with a 3s–5s Dead Man's Switch.
- **Economy & STRIDE Integrity**: Verify simultaneous bidirectional cashflows (`Inflow + Outflow` same tick) and algebraic conservation ($\sum \text{allocated} + \text{free} = \text{total}$). Check STRIDE threats on `src/domain/protocol/`, `src/server/network/`, `src/client/network/`, bot scheduling, and transactions.
- **Zero-Ambiguity Plans & Cognitive Ownership**: Open Track 1 Plans with `## 0. USER INTENT ANCHOR` (`<= 12` lines, `Confirmed / Assumed / Unknown`, `Explicitly Dropped`), run `npm run probe:surface -- <files>` + `node scripts/audit_plan.mjs <plan>`, and disclose `Silent Decisions`, `What Checks Did NOT Prove`, and `Principles Applied`. End multi-step turns with `**Goal**` | `**Done**` | `**Next**` | `**Needs you**`.
- **SpecGuard & Living SSOT**: Protect `tests/formal/**` and `[LOCKED-ORACLE]` tests from deletion/relaxation unless marked `Superseded / Pivoted` in Plan `§0`; forbid `implementer` editing `tests/**` or `vi.mock` on target modules. Update `docs/FEATURE_MAP.md` (`<= 30 KB`) whenever domain rules, economy, FSM, protocol, or UI affordances change; keep `docs/domain/gotchas/*.md` as concise invariant rulebooks (`<= 15–20 KB`).
- **Evidence-First Debugging & Teardown**: Gather runtime facts (`?debug=3d`, `window.__vtcoon`, `npm run analyze:log <dump.json>`) before editing; fail (`Exit 3`) on leaked sockets/timers/handles.

## 3. SDLC & SUBTRACTION CADENCE
- **Default (Skill-Guided Direct Flow)**: Main agent loads relevant `.agents/skills/*` on demand -> implements directly -> verifies via mechanical gates + visual check (when 3D/UI changes). Zero mandatory subagent chains or audit files for small/medium work.
- **Track 1 (Major Milestone / High-Risk Core, `50–250 LOC`)**: Plan in `.agents/plans/PLAN_[ID].md` (`audit_plan.mjs`) -> `fresh-reviewer` (Plan Challenge when architectural) -> optionally split `qa-tester` (RED) + `implementer` (GREEN) for complex FSM/Economy/Protocol slices -> gates + `fresh-reviewer` (Diff/UI Review, + `game-3d-visual-critic` for 3D) -> milestone evidence.
- **Track 2 (`Express`, `< 50 LOC`, 0 schema/FSM/net)** & **Pure Type Refactor**: Direct minimal edit -> `npm run prefilter` + `tsc --noEmit` + `npm run lint:boundaries` + `npm test`.
- **Subtraction Pass**: Periodically consolidate unions/lookup tables, promote recurring prose rules to scripts/linters, prune unused skills, and delete dead text.

## 4. HARD LAWS & SCOPE
- **LOC & Subsystem Hygiene**: Tier 1 (Domain/FSM/Server) `<= 400 LOC` (refactor-first at `>= 350`); Tier 2 (UI/3D/Views) `<= 500 LOC`; Tier 3 (Static Config) `<= 800 LOC`; Living Tests `<= 600 LOC`; Root `scripts/*.mjs` facades `<= 200 LOC`. Expose `index.ts` subsystem facades (no `../../../../` deep relative imports, 0 circular SCCs).
- **Testing & CLI**: `1–4` asserts per `it()`, 0 loops inside tests, `>= 1` negative test + relational covariance on pure calcs; consumer integration test for every helper (`Wiring Parity`). Bounded CLI timers (`<= 3s` exit grace).

## 5. SSOT DOMAIN GOTCHAS (`docs/domain/gotchas/`)
- Master Feature Map: [`FEATURE_MAP.md`](file:///c:/Users/HP/Documents/GitHub/vtcoon/docs/FEATURE_MAP.md)
- Pillars: [`fsm_lifecycle.md`](file:///c:/Users/HP/Documents/GitHub/vtcoon/docs/domain/gotchas/fsm_lifecycle.md) | [`economy_treasury.md`](file:///c:/Users/HP/Documents/GitHub/vtcoon/docs/domain/gotchas/economy_treasury.md) | [`bot_negotiation.md`](file:///c:/Users/HP/Documents/GitHub/vtcoon/docs/domain/gotchas/bot_negotiation.md) | [`network_delta.md`](file:///c:/Users/HP/Documents/GitHub/vtcoon/docs/domain/gotchas/network_delta.md) | [`ui_ergonomics.md`](file:///c:/Users/HP/Documents/GitHub/vtcoon/docs/domain/gotchas/ui_ergonomics.md) | [`3d_cinematics.md`](file:///c:/Users/HP/Documents/GitHub/vtcoon/docs/domain/gotchas/3d_cinematics.md) | [`testing_traps.md`](file:///c:/Users/HP/Documents/GitHub/vtcoon/docs/domain/gotchas/testing_traps.md) | [`deep_modules.md`](file:///c:/Users/HP/Documents/GitHub/vtcoon/docs/domain/gotchas/deep_modules.md)
