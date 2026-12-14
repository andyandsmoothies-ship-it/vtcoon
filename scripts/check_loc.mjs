#!/usr/bin/env node
/**
 * scripts/check_loc.mjs — LOC & Hot SSOT Budget Guard for theuninked (Monorepo + Game)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TIER_RULES = {
  SIM_CORE: { name: 'Sim Core (packages/sim)', ceiling: 600, warn: 480, grace: 30 },
  TIER1_LOGIC: { name: 'Tier 1 (Domain/Tools/Logic)', ceiling: 800, warn: 650, grace: 40 },
  TIER2_UI: { name: 'Tier 2 (Render/Spine/Preact UI)', ceiling: 1350, warn: 1080, grace: 68 },
  CSS_STYLES: { name: 'CSS Styles (Stylesheets)', ceiling: 1350, warn: 1100, grace: 65 },
  TIER3_STATIC: { name: 'Tier 3 (Content JSON/Locales/Fixtures)', ceiling: 1800, warn: 1500, grace: 90 },
  TESTS: { name: 'Contract / Determinism / Formal Tests', ceiling: 1000, warn: 800, grace: 50 },
  SCRIPTS: { name: 'Harness Scripts / Tooling', ceiling: 9999, warn: 1000, grace: 0 },
  HOT_RULES: { name: 'Hot Rules (Constitution)', ceiling: 250, warn: 200, grace: 15, maxKB: 20, maxLineChars: 1500 },
  HOT_LEDGER: { name: 'Hot Ledger / SSOT Map', ceiling: 250, warn: 200, grace: 15, maxKB: 24, maxLineChars: 550 },
  COLD_ARCHIVE: { name: 'Cold Archive / Reports', ceiling: 9999, warn: 9999, grace: 0 },
  MODULAR_DOCS: { name: 'Modular Documentation', ceiling: 9999, warn: 750, grace: 0, warnKB: 80 },
  DOCS: { name: 'Documentation / Meta', ceiling: 9999, warn: 1000, grace: 0 },
};

function toRelPosix(filePath) {
  const rel = path.isAbsolute(filePath) ? path.relative(process.cwd(), filePath) : filePath;
  return rel.replace(/\\/g, '/').replace(/^\.\//, '');
}

export function categorizeTier(filePath) {
  const norm = toRelPosix(filePath);
  const base = path.posix.basename(norm);
  if (norm.startsWith('tests/') || norm.includes('/tests/') || norm.includes('.test.') || norm.includes('.spec.')) {
    return 'TESTS';
  }
  if (norm.endsWith('.md') || norm.startsWith('docs/') || norm.includes('/docs/')) {
    if (norm.startsWith('docs/reports/') || norm.startsWith('docs/archive/') || norm.startsWith('docs/raw_inputs/') || base.includes('history_archive')) {
      return 'COLD_ARCHIVE';
    }
    if (norm === 'GEMINI.md' || norm === 'CLAUDE.md' || norm === 'AGENTS.md') return 'HOT_RULES';
    if (base.endsWith('_epic_ledger.md') || base === 'LEDGER.md') return 'HOT_LEDGER';
    return 'MODULAR_DOCS';
  }
  if (norm.startsWith('scripts/') || norm.includes('/scripts/')) return 'SCRIPTS';
  if (norm.endsWith('.css')) return 'CSS_STYLES';
  if (norm.startsWith('packages/content/') || norm.includes('locales/') || norm.includes('fixtures/')) return 'TIER3_STATIC';
  if (norm.startsWith('packages/sim/')) return 'SIM_CORE';
  if (norm.startsWith('apps/web/') || norm.endsWith('.tsx')) return 'TIER2_UI';
  return 'TIER1_LOGIC';
}

export function measureFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return { filePath, exists: false, tierKey: categorizeTier(filePath), totalLines: 0, nonEmptySloc: 0, byteSize: 0, kb: 0, maxLineChars: 0 };
  }
  const byteSize = fs.statSync(filePath).size;
  const lines = fs.readFileSync(filePath, 'utf8').split('\n');
  const maxLineChars = lines.reduce((m, l) => Math.max(m, l.replace(/\r$/, '').length), 0);
  const nonEmptySloc = lines.filter((l) => {
    const t = l.trim();
    return t.length > 0 && !t.startsWith('//') && !t.startsWith('/*') && !t.startsWith('*') && t !== '*/';
  }).length;
  return {
    filePath,
    exists: true,
    tierKey: categorizeTier(filePath),
    totalLines: lines.length,
    nonEmptySloc,
    byteSize,
    kb: Number((byteSize / 1024).toFixed(1)),
    maxLineChars,
  };
}

export function auditLocTarget(filePath) {
  const m = measureFile(filePath);
  const rule = TIER_RULES[m.tierKey];
  if (!m.exists) return { ...m, rule, status: 'MISSING' };
  const isHot = m.tierKey === 'HOT_RULES' || m.tierKey === 'HOT_LEDGER';
  if (isHot) {
    if (m.totalLines > rule.ceiling || m.kb > rule.maxKB || m.maxLineChars > rule.maxLineChars) {
      return { ...m, rule, status: 'OVER_CEILING' };
    }
    return { ...m, rule, status: m.totalLines > rule.warn ? 'WARN' : 'OK' };
  }
  if (m.totalLines > rule.ceiling + rule.grace) return { ...m, rule, status: 'OVER_CEILING' };
  if (m.totalLines > rule.ceiling) return { ...m, rule, status: 'GRACE_ZONE' };
  if (m.totalLines > rule.warn || (rule.warnKB && m.kb > rule.warnKB)) return { ...m, rule, status: 'WARN' };
  return { ...m, rule, status: 'OK' };
}

function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  if (args.length === 0) {
    console.error('Usage: node scripts/check_loc.mjs <file1> [file2 ...]');
    process.exit(1);
  }
  let hasFail = false;
  console.log('| File | Tier | Lines | Size | Status |');
  console.log('| :--- | :--- | :---: | :---: | :--- |');
  for (const target of args) {
    const res = auditLocTarget(target);
    if (res.status === 'OVER_CEILING') hasFail = true;
    console.log(`| \`${target}\` | ${res.rule.name} | ${res.totalLines} | ${res.kb} KB | ${res.status} |`);
  }
  if (hasFail) {
    console.error('Because: GEMINI.md#2-project-harness-iron-laws & docs/PRINCIPLES.md');
    process.exit(1);
  }
}

if (Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
