---
name: split-memory
description: Partition bloated rules, ledgers, or domain docs into lean Hot SSOT indexes and Cold Archives enforced by mechanical gates.
---

# Split Memory (Hot / Cold SSOT Architecture)

Separate what agents load on **every turn** (Hot SSOT) from historical/detailed records queried **on demand** (Cold Archive).

## 1. Hard Context Budgets (Enforced by `check_loc.mjs` & `fast_prefilter.mjs`)
| Tier | Target Files | Max Size | Max Lines | Max Line Width |
| :--- | :--- | :---: | :---: | :---: |
| **Hot Rules** | `GEMINI.md`, `CLAUDE.md`, `AGENTS.md` | `<= 20 KB` | `<= 250` | `<= 1500 ch` |
| **Hot Ledger** | `*_epic_ledger.md`, `FEATURE_MAP.md`, `LEDGER.md` | `<= 12 KB` | `<= 150` | `<= 550 ch` |
| **Modular Docs** | `docs/domain/*.md`, `docs/adr/*.md` | `<= 25 KB` (warn) | `<= 450` (warn) | `—` |
| **Cold Archive** | `history_archive.md`, `docs/reports/**`, templates | Unbounded | Unbounded | Queried via `query_docs` |

## 2. Archival Refactor Procedure (Zero Information Loss)
1. **Back up verbatim first**: Copy the bloated ledger/doc to `history_archive.md` (or topic subfiles in `docs/domain/`).
2. **Preserve 4 Hot Sections Only**:
   - Header + link to `history_archive.md` and current baseline metrics.
   - **Active Architecture & Domain Invariants** (bulleted rules actually governing current code).
   - **Vertical Slice Registry** (`1 concise row` per slice, `<= 400 ch/row`, linking `docs/reports/`).
   - **Active Tech Debt & DoD** (open items only; move resolved debt details to archive).
3. **Verify**: Run `node scripts/check_loc.mjs <hot-files>` and `node scripts/query_docs.mjs ledger <ledger> --recent 5`.
