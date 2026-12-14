#!/usr/bin/env node
/**
 * scripts/audit_plan.mjs — Station 1 Plan Pre-Flight Auditor for theuninked (Monorepo + Game).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE_PATH_RE = /^(?:(?:packages|apps)\/[a-z0-9._-]+\/(?:src|tests?)|src|app|lib|tests?|scripts)\/[^\s`*?{}[\]]+\.[a-z0-9]+$/i;
const ROOT_CONFIG_RE = /^(?:package\.json|pnpm-workspace\.yaml|vite\.config\.[tj]s|vitest\.config\.[tj]s|tsconfig(?:\.[a-z]+)?\.json)$/i;
const ACTION_RE = /\b(CREATE|MODIFY|DELETE|NEW|BASELINE)\b|\*\*Mới\*\*/i;

function extractSection(md, headingRe) {
  const out = [];
  let active = false;
  for (const line of md.split(/\r?\n/)) {
    if (headingRe.test(line)) { active = true; continue; }
    if (active && /^##\s/.test(line)) break;
    if (active) out.push(line);
  }
  return out.join('\n');
}

function stripSection(md, headingRe) {
  const out = [];
  let skipping = false;
  for (const line of md.split(/\r?\n/)) {
    if (headingRe.test(line)) { skipping = true; continue; }
    if (skipping && /^#{1,3}\s/.test(line)) skipping = false;
    if (!skipping) out.push(line);
  }
  return out.join('\n');
}

function parseBlastRadiusRows(planContent) {
  const rows = [];
  for (const line of planContent.split(/\r?\n/)) {
    if (!/^\s*\|/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 2) continue;
    const pathMatch = cells[0].match(/`([^`\r\n]+)`/);
    if (!pathMatch) continue;
    const filePath = pathMatch[1].replace(/\\/g, '/').replace(/^\.\//, '');
    if (!CODE_PATH_RE.test(filePath) && !ROOT_CONFIG_RE.test(filePath)) continue;
    const actionMatch = cells[1].match(ACTION_RE);
    const rawAction = actionMatch ? actionMatch[0].toUpperCase() : 'MODIFY';
    const action = rawAction.includes('MỚI') ? 'CREATE' : rawAction;
    const numericCell = cells.slice(2, 5).find((c) => /^\d+$/.test(c));
    rows.push({ filePath, action, declaredLoc: numericCell ? Number(numericCell) : null });
  }
  return rows;
}

function auditBlastRadiusTableSyntax(planContent, errors) {
  const section = extractSection(planContent, /^##\s+\d*\.?\s*.*BLAST RADIUS/im);
  if (!section) return;
  for (const line of section.split(/\r?\n/)) {
    if (!/^\s*\|/.test(line) || /^\s*\|\s*:?-/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 2) continue;
    if (cells.some((c) => /`[^`]*[/.][^`]*\*[^`]*`|`[^`]*\*[^`]*[/.][^`]*`/.test(c))) {
      errors.push(`[PLAN-WILDCARD] Wildcard '*' forbidden in Blast Radius row: ${cells[0]}`);
    }
    const col0HasPath = /`(?:packages|apps|src|app|lib|tests?|scripts|docs|package\.json|pnpm-workspace\.yaml|vite\.config|tsconfig)/i.test(cells[0]);
    const col1HasCode = /`(?:(?:packages|apps)\/[a-z0-9._-]+\/)?(?:src|tests?|scripts)\/[^`]+\.[a-z0-9]+`/i.test(cells[1]);
    if (!col0HasPath && col1HasCode) {
      errors.push(`[PLAN-SCOPE-FORMAT] Put one explicit path per row in column 1 (not grouped under '${cells[0]}').`);
    }
  }
}

function loadCatalogIds(repoRoot) {
  const ids = new Set();
  const sources = [
    { file: 'packages/sim/src/bamboo_talents.ts', re: /BAMBOO_TALENT_IDS(?:\s*:[^=]+)?\s*=\s*\[([\s\S]*?)\]/ },
    { file: 'packages/content/src/schemas.ts', re: /CO_LOA_BASTION_IDS(?:\s*:[^=]+)?\s*=\s*\[([\s\S]*?)\]/ },
  ];
  for (const s of sources) {
    const full = path.join(repoRoot, s.file);
    if (!fs.existsSync(full)) continue;
    const match = fs.readFileSync(full, 'utf8').match(s.re);
    if (!match) continue;
    for (const m of match[1].matchAll(/['"]([a-z0-9_]+)['"]/g)) ids.add(m[1]);
  }
  return ids;
}

function auditCatalogGhostIds(prose, repoRoot, errors) {
  const catalogIds = loadCatalogIds(repoRoot);
  if (catalogIds.size === 0) return;
  const suffixMap = new Map();
  for (const id of catalogIds) {
    const parts = id.split('_');
    if (parts.length >= 2) suffixMap.set(parts.slice(-2).join('_'), id);
  }
  const seen = new Set();
  for (const m of prose.matchAll(/`([a-z][a-z0-9]*(?:_[a-z0-9]+){2,})`/g)) {
    const tok = m[1];
    if (seen.has(tok) || catalogIds.has(tok)) continue;
    if (/^(?:bastion|enemy|hero|ally|boss)_/.test(tok)) continue;
    seen.add(tok);
    const suffix = tok.split('_').slice(-2).join('_');
    const nearMatch = suffixMap.get(suffix);
    if (nearMatch) {
      errors.push(`[PLAN-GHOST-ID] '${tok}' resembles catalog ID '${nearMatch}' but does not exist on disk.`);
    }
  }
}

function auditSimTypesAndUiBoundary(planContent, prose, declaredPaths, repoRoot, errors) {
  const typesPath = path.join(repoRoot, 'packages', 'sim', 'src', 'types.ts');
  if (fs.existsSync(typesPath) && !declaredPaths.has('packages/sim/src/types.ts')) {
    const typesSrc = fs.readFileSync(typesPath, 'utf8');
    const knownFields = new Set([...typesSrc.matchAll(/^\s*(?:readonly\s+)?([a-z][a-zA-Z0-9]*)\??:/gm)].map((m) => m[1]));
    const newFieldRe = /(?:trường mới|new field|thêm field|add field)[^\n`]{0,24}`([a-z][a-zA-Z0-9]+)`|`([a-z][a-zA-Z0-9]+)`\s*(?:\([^)]*\))?\s*(?:trên|on)\s+`?(?:EnemyEntity|HeroUnitState|BastionInstance|SimState)`?/gi;
    const seen = new Set();
    for (const m of prose.matchAll(newFieldRe)) {
      const field = m[1] ?? m[2];
      if (!field || seen.has(field) || knownFields.has(field)) continue;
      seen.add(field);
      errors.push(`[PLAN-MISSING-TYPES] New field '${field}' is not in packages/sim/src/types.ts, but types.ts is missing from Blast Radius.`);
    }
  }
  const blastSection = extractSection(planContent, /^##\s+\d*\.?\s*.*BLAST RADIUS/im);
  const rawSimEventRe = /\b(?:SimEvent|VOLLEY_LAUNCHED|HERO_MIRACLE_CAST|ENEMY_STRIKE_BASTION|IMPACT_HIT|BOSS_TELEGRAPH|BOSS_SURGE)\b/;
  for (const line of blastSection.split(/\r?\n/)) {
    if (!/^\s*\|/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length < 2) continue;
    const pathMatch = cells[0].match(/`([^`\r\n]+)`/);
    if (!pathMatch || !pathMatch[1].startsWith('apps/web/src/ui/')) continue;
    const desc = cells.slice(1).join(' ');
    if (rawSimEventRe.test(desc) && !/\bHudSnapshot\b/.test(desc)) {
      errors.push(`[PLAN-LAW1-UI-EVENT] '${pathMatch[1]}' mentions raw SimEvent in Blast Radius; UI reads HudSnapshot only (Hard Law 1).`);
    }
  }
  const unitsPath = path.resolve(repoRoot, 'packages/content/eras/co_loa/units.json');
  if (fs.existsSync(unitsPath)) {
    const unitsSrc = fs.readFileSync(unitsPath, 'utf8');
    const seenUnit = new Set();
    for (const m of planContent.matchAll(/unitId\s*===\s*'([a-z0-9_]+)'/g)) {
      const uid = m[1];
      if (!uid || seenUnit.has(uid)) continue;
      seenUnit.add(uid);
      if (!unitsSrc.includes(`"${uid}"`)) {
        errors.push(`[PLAN-UNKNOWN-UNIT] unitId '${uid}' not found in packages/content/eras/co_loa/units.json.`);
      }
    }
  }
  const hudTypesPath = path.resolve(repoRoot, 'packages/sim/src/types_events.ts');
  if (fs.existsSync(hudTypesPath)) {
    const hudSrc = fs.readFileSync(hudTypesPath, 'utf8');
    const seenSnap = new Set();
    for (const m of planContent.matchAll(/\bsnap\.([a-zA-Z][a-zA-Z0-9_]*)\b/g)) {
      const field = m[1];
      if (!field || seenSnap.has(field)) continue;
      seenSnap.add(field);
      if (!new RegExp(`\\b${field}\\b`).test(hudSrc)) {
        errors.push(`[PLAN-UNKNOWN-HUD-FIELD] 'snap.${field}' not found on HudSnapshot in packages/sim/src/types_events.ts.`);
      }
    }
  }
}

export function auditPlanMarkdown(planContent, repoRoot = process.cwd(), options = {}) {
  const errors = [];
  const locTolerance = options.locTolerance ?? 20;
  const required = [
    { label: 'User Intent Anchor', re: /^##\s+\d*\.?\s*.*INTENT ANCHOR/im },
    { label: 'Blast Radius', re: /^##\s+\d*\.?\s*.*BLAST RADIUS/im },
    { label: 'Explicitly Dropped / Scope', re: /EXPLICITLY DROPPED/im },
    { label: 'Cognitive Ownership / Assumptions', re: /COGNITIVE OWNERSHIP|SILENT DECISIONS/im },
  ];
  for (const req of required) {
    if (!req.re.test(planContent)) errors.push(`[PLAN-STRUCT] Missing required section: ${req.label}`);
  }

  auditBlastRadiusTableSyntax(planContent, errors);
  const rows = parseBlastRadiusRows(planContent);
  if (rows.length === 0) errors.push('[PLAN-BLAST] No governed file rows found in Blast Radius table.');

  const createdPaths = new Set();
  const declaredPaths = new Set();
  let touchesHarness = false;

  for (const row of rows) {
    declaredPaths.add(row.filePath);
    if (row.filePath.startsWith('scripts/')) touchesHarness = true;
    const full = path.resolve(repoRoot, row.filePath);
    const exists = fs.existsSync(full);

    if (row.action === 'CREATE' || row.action === 'NEW') {
      createdPaths.add(row.filePath);
      if (options.postImpl && !exists) errors.push(`[PLAN-CREATE-MISSING] '${row.filePath}' marked CREATE but missing after implementation.`);
      if (!options.postImpl && exists) errors.push(`[PLAN-CREATE-EXISTS] '${row.filePath}' marked CREATE but already exists on disk.`);
      continue;
    }
    if (!exists) {
      errors.push(`[PLAN-GHOST-FILE] '${row.filePath}' marked ${row.action} does not exist on disk.`);
      continue;
    }
    if (!options.postImpl && row.declaredLoc !== null && row.declaredLoc > 0) {
      const actualLoc = fs.readFileSync(full, 'utf8').split(/\r?\n/).length;
      if (Math.abs(actualLoc - row.declaredLoc) > locTolerance) {
        errors.push(`[PLAN-STALE-LOC] '${row.filePath}' declares ${row.declaredLoc} LOC, disk is ${actualLoc} LOC.`);
      }
    }
  }

  if (touchesHarness) {
    const activeBody = stripSection(planContent, /^###\s+.*Explicitly Dropped/i);
    if (!/^\s*>\s*\*\*Authorization Tag\*\*:\s*`?\[HARNESS_MUTATION_AUTHORIZED\]/m.test(activeBody)) {
      errors.push('[PLAN-HARNESS-AUTH] Plan touches scripts/* without [HARNESS_MUTATION_AUTHORIZED].');
    }
  }

  const prose = stripSection(planContent, /^###\s+.*Explicitly Dropped/i);
  auditCatalogGhostIds(prose, repoRoot, errors);
  auditSimTypesAndUiBoundary(planContent, prose, declaredPaths, repoRoot, errors);
  const backtickRe = /`((?:(?:packages|apps)\/[a-z0-9._-]+\/(?:src|tests?)|src|app|lib|tests?|scripts)\/[^`\s*?{}[\]]+\.[a-z0-9]+)`/gi;
  const checked = new Set();
  for (const m of prose.matchAll(backtickRe)) {
    const rel = m[1].replace(/\\/g, '/');
    if (checked.has(rel) || createdPaths.has(rel) || declaredPaths.has(rel)) continue;
    checked.add(rel);
    if (!fs.existsSync(path.resolve(repoRoot, rel))) {
      errors.push(`[PLAN-GHOST-REF] Referenced path '${rel}' missing on disk and not marked CREATE.`);
    }
  }
  return { ok: errors.length === 0, errors, fileCount: rows.length };
}

function main() {
  const planArg = process.argv[2];
  if (!planArg) { console.error('Usage: node scripts/audit_plan.mjs <path/to/PLAN.md>'); process.exit(1); }
  const fullPlan = path.resolve(process.cwd(), planArg);
  if (!fs.existsSync(fullPlan)) { console.error(`❌ Plan file not found: ${planArg}`); process.exit(1); }
  const res = auditPlanMarkdown(fs.readFileSync(fullPlan, 'utf8'), process.cwd());
  if (!res.ok) {
    console.error(`❌ [AUDIT-PLAN] ${res.errors.length} issue(s) in ${planArg}:`);
    res.errors.forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }
  console.log(`✅ [AUDIT-PLAN] ${planArg} passed (${res.fileCount} blast-radius files verified).`);
}

if (Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
