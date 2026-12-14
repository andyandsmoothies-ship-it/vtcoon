#!/usr/bin/env node
/**
 * scripts/check_scope.mjs — Mechanical Scope Creep Auditor (Single & Multi-Plan).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT_GOVERNED_FILES = new Set([
  'vite.config.ts', 'vitest.config.ts', 'vitest.config.mjs',
  'eslint.config.js', 'eslint.config.mjs', 'tsconfig.json',
  'tsconfig.base.json', 'package.json', 'pnpm-workspace.yaml', 'index.html',
]);
const WILDCARD_PATTERN = /[*?{}[\]]/;
const GOVERNED_PREFIX_PATTERN = /^(?:packages|apps|src|tests|scripts)\//;
const AUTHORIZATION_TAG_PATTERN = /^\s*>\s*\*\*Authorization Tag\*\*:\s*`?\[HARNESS_MUTATION_AUTHORIZED\]/m;

function normalizeScopePath(filePath) {
  return String(filePath).trim().replace(/\\/g, '/').replace(/^\.\//, '');
}

function stripExplicitlyDroppedSection(planContent) {
  return String(planContent).replace(/^###\s+(?:2\.2\b|Explicitly\s+Dropped\b)[^\r\n]*(?:\r?\n(?!(?:##\s)).*)*/gim, '');
}

function extractCol1BacktickCells(planContent) {
  const cells = [];
  const re = /^\s*\|\s*`([^`\r\n]+)`\s*\|/gm;
  let m;
  while ((m = re.exec(planContent)) !== null) cells.push(normalizeScopePath(m[1]));
  return cells;
}

export function isGovernedScopeFile(filePath) {
  const norm = normalizeScopePath(filePath);
  if (!norm || norm.includes('.tmp_') || norm.includes('.bak_') || norm.endsWith('.log')) return false;
  if (ROOT_GOVERNED_FILES.has(norm)) return true;
  return GOVERNED_PREFIX_PATTERN.test(norm);
}

export function extractRegisteredFiles(planContent) {
  const registered = new Set();
  for (const candidate of extractCol1BacktickCells(planContent)) {
    if (isGovernedScopeFile(candidate)) registered.add(candidate);
  }
  return registered;
}

export function findUnregisteredFiles(modifiedFiles, registeredFiles) {
  return modifiedFiles
    .map(normalizeScopePath)
    .filter((norm) => isGovernedScopeFile(norm) && !registeredFiles.has(norm));
}

export function auditHarnessAuthorization(planContent, harnessFiles, registeredFiles) {
  const errors = [];
  const strippedPlan = stripExplicitlyDroppedSection(planContent);
  const col1Set = new Set(extractCol1BacktickCells(strippedPlan));
  const normRegistered = new Set([...(registeredFiles || [])].map(normalizeScopePath));

  for (const cell of col1Set) {
    if (GOVERNED_PREFIX_PATTERN.test(cell) && WILDCARD_PATTERN.test(cell)) {
      errors.push(`Wildcard pattern forbidden in Plan Col-1 governed path: ${cell}`);
    }
  }
  const normHarness = (harnessFiles || []).map(normalizeScopePath);
  if (normHarness.length === 0) return { ok: errors.length === 0, errors };

  if (!AUTHORIZATION_TAG_PATTERN.test(strippedPlan)) {
    errors.push('Missing active `> **Authorization Tag**: [HARNESS_MUTATION_AUTHORIZED]`.');
  }
  for (const hf of normHarness) {
    if (!normRegistered.has(hf)) errors.push(`Harness file missing from Blast Radius: ${hf}`);
  }
  return { ok: errors.length === 0, errors };
}

export function auditMultiPlanScope(planContents, modifiedFiles, harnessFiles) {
  const unionRegistered = new Set();
  const errors = [];
  for (const content of planContents) {
    for (const f of extractRegisteredFiles(content)) unionRegistered.add(f);
    const stripped = stripExplicitlyDroppedSection(content);
    for (const cell of extractCol1BacktickCells(stripped)) {
      if (GOVERNED_PREFIX_PATTERN.test(cell) && WILDCARD_PATTERN.test(cell)) {
        errors.push(`Wildcard pattern forbidden in Plan Col-1 governed path: ${cell}`);
      }
    }
  }
  const unregistered = findUnregisteredFiles(modifiedFiles || [], unionRegistered);
  const normHarness = (harnessFiles || []).map(normalizeScopePath);
  if (normHarness.length > 0) {
    const anyAuthorized = planContents.some((c) => AUTHORIZATION_TAG_PATTERN.test(stripExplicitlyDroppedSection(c)));
    if (!anyAuthorized) errors.push('Missing active `> **Authorization Tag**: [HARNESS_MUTATION_AUTHORIZED]`.');
    for (const hf of normHarness) {
      if (!unionRegistered.has(hf)) errors.push(`Harness file missing from Blast Radius: ${hf}`);
    }
  }
  return { ok: unregistered.length === 0 && errors.length === 0, unregistered, harnessErrors: errors };
}

function resolvePlanPaths(cliArgs, allModified) {
  const explicit = cliArgs.filter((a) => !a.startsWith('-'));
  if (explicit.length > 0) {
    return explicit.map((a) => {
      const resolved = path.resolve(process.cwd(), a);
      if (!fs.existsSync(resolved)) {
        console.error(`❌ Plan file not found: ${a}`);
        process.exit(1);
      }
      return resolved;
    });
  }
  if (allModified) {
    const statusOutput = execSync('git status --porcelain -uall', { encoding: 'utf-8' });
    const modifiedPlans = [];
    for (const rawLine of statusOutput.split('\n')) {
      if (!rawLine.trim() || rawLine[0] === 'D' || rawLine[1] === 'D') continue;
      const target = rawLine.slice(3).trim().split('->').pop().trim().replace(/^"|"$/g, '').replace(/\\/g, '/');
      if (/^\.agents\/plans\/PLAN_.*\.md$/i.test(target) && fs.existsSync(path.resolve(process.cwd(), target))) {
        modifiedPlans.push(path.resolve(process.cwd(), target));
      }
    }
    if (modifiedPlans.length > 0) return modifiedPlans;
  }
  const plansDir = path.resolve(process.cwd(), '.agents/plans');
  if (!fs.existsSync(plansDir)) { console.error('❌ .agents/plans directory does not exist.'); process.exit(1); }
  const files = fs.readdirSync(plansDir)
    .filter((f) => f.startsWith('PLAN_') && f.endsWith('.md'))
    .map((f) => ({ path: path.join(plansDir, f), mtime: fs.statSync(path.join(plansDir, f)).mtimeMs }))
    .toSorted((a, b) => b.mtime - a.mtime);
  if (files.length === 0) { console.error('❌ No PLAN_*.md files found in .agents/plans/'); process.exit(1); }
  return [files[0].path];
}

function getModifiedFiles(stagedOnly = false) {
  const statusOutput = execSync('git status --porcelain -uall', { encoding: 'utf-8' });
  const files = new Set();
  const harnessFiles = new Set();
  for (const rawLine of statusOutput.split('\n')) {
    if (!rawLine.trim()) continue;
    if (stagedOnly && (rawLine[0] === ' ' || rawLine[0] === '?')) continue;
    const rawTarget = rawLine.slice(3).trim();
    const targetPart = rawTarget.includes('->') ? rawTarget.split('->')[1].trim() : rawTarget;
    const filePath = targetPart.replace(/^"|"$/g, '').replace(/\\/g, '/');
    if (isGovernedScopeFile(filePath)) {
      files.add(filePath);
      if (filePath.startsWith('scripts/')) harnessFiles.add(filePath);
    }
  }
  return { modifiedFiles: Array.from(files), harnessFiles: Array.from(harnessFiles) };
}

export function isScopeRequired(repoRoot = process.cwd(), cliArgs = []) {
  if (cliArgs.includes('--strict') || cliArgs.some((a) => !a.startsWith('-'))) return true;
  try {
    const cfgPath = path.join(repoRoot, '.agents/harness.json');
    if (!fs.existsSync(cfgPath)) return true;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (cfg?.mode === 'greenfield' && cfg?.strictScope !== true) return false;
    return true;
  } catch {
    return true;
  }
}

function main() {
  const args = process.argv.slice(2);
  if (!isScopeRequired(process.cwd(), args)) {
    console.log('✅ [SCOPE_CONFINEMENT] Greenfield mode active (strictScope=false) — exploratory edits permitted.');
    return;
  }
  const planPaths = resolvePlanPaths(args, args.includes('--all-modified-plans'));
  const planContents = planPaths.map((p) => fs.readFileSync(p, 'utf-8'));
  const { modifiedFiles, harnessFiles } = getModifiedFiles(args.includes('--staged'));

  const res = auditMultiPlanScope(planContents, modifiedFiles, harnessFiles);
  if (res.harnessErrors.length > 0) {
    res.harnessErrors.forEach((e) => console.error(`❌ [HARNESS_LOCK] ${e}`));
    process.exit(1);
  }
  if (res.unregistered.length > 0) {
    console.error(`❌ [SCOPE_CREEP] ${res.unregistered.length} unregistered file(s):`);
    res.unregistered.forEach((f) => console.error(`  - ${f}`));
    process.exit(1);
  }
  console.log(`✅ [SCOPE_CONFINEMENT] ${modifiedFiles.length} modified file(s) match ${planPaths.map((p) => path.basename(p)).join(', ')}.`);
}

if (Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
