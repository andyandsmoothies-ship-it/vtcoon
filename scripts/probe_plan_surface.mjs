#!/usr/bin/env node
/**
 * scripts/probe_plan_surface.mjs — Station 0 Pre-Flight Surface Prober for theuninked.
 */
import fs from 'node:fs';
import path from 'node:path';
import { measureFile, TIER_RULES } from './check_loc.mjs';
import { getMarkdownOutline } from './query_docs.mjs';

const CODE_EXT_RE = /\.(ts|tsx|js|jsx|mjs|json|py)$/;
const filePaths = process.argv.slice(2).filter((f) => !f.startsWith('--'));
if (filePaths.length === 0) {
  console.error('Usage: node scripts/probe_plan_surface.mjs <file1> [file2 ...]');
  process.exit(1);
}

function collectSourceFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'dist') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) collectSourceFiles(full, out);
    else if (CODE_EXT_RE.test(ent.name)) out.push(full);
  }
  return out;
}

const repoRoot = process.cwd();
const allCode = ['packages', 'apps', 'src', 'tests', 'scripts'].flatMap((d) => collectSourceFiles(path.join(repoRoot, d)));
const e2eFiles = collectSourceFiles(path.join(repoRoot, 'tests/e2e'));
const e2eSelectors = new Set();
for (const ef of e2eFiles) {
  const src = fs.readFileSync(ef, 'utf8');
  for (const m of src.matchAll(/(?:locator|waitForSelector|querySelector(?:All)?)\(\s*['"`]([^'"`]+)['"`]/g)) {
    for (const cls of m[1].match(/\.[a-z][a-z0-9_-]{2,}/gi) ?? []) e2eSelectors.add(cls);
    for (const tid of m[1].match(/data-testid=["']?([a-z0-9_-]+)["']?/gi) ?? []) e2eSelectors.add(tid.replace(/['"]/g, ''));
  }
}

console.log('| File | Action | Current LOC | Tier Ceiling | Callers |');
console.log('| :--- | :---: | :---: | :---: | :---: |');

for (const raw of filePaths) {
  const full = path.resolve(repoRoot, raw);
  const rel = path.relative(repoRoot, full).replace(/\\/g, '/');
  const m = measureFile(full);
  const rule = TIER_RULES[m.tierKey];
  if (!m.exists) {
    console.log(`| \`${rel}\` | CREATE | 0 | ${rule.ceiling} | 0 |`);
    continue;
  }
  const stem = path.basename(raw, path.extname(raw));
  const callerCount = allCode.filter((f) => f !== full && fs.readFileSync(f, 'utf8').includes(stem)).length;
  console.log(`| \`${rel}\` | MODIFY | ${m.totalLines} | ${rule.ceiling} | ${callerCount} |`);
  const content = fs.readFileSync(full, 'utf8');
  if (raw.endsWith('.md')) {
    const outline = getMarkdownOutline(content);
    console.error(`  Outline (${rel}): ${outline.map((h) => `${h.title}[L${h.startLine}-${h.endLine}]`).slice(0, 8).join(', ')}`);
  }
  if (/\.(tsx|jsx|css)$/i.test(rel) && e2eSelectors.size > 0) {
    const hits = [...e2eSelectors].filter((s) => content.includes(s.startsWith('.') ? s.slice(1) : s)).toSorted();
    if (hits.length > 0) console.error(`  Locked E2E selectors (tests/e2e): ${hits.slice(0, 16).join(', ')}${hits.length > 16 ? ` (+${hits.length - 16})` : ''}`);
  }
  if (rel.endsWith('dong_ho.css') || rel.endsWith('modals.css')) {
    const lintPath = path.join(repoRoot, 'scripts/lint_game.mjs');
    if (fs.existsSync(lintPath)) {
      const lintSrc = fs.readFileSync(lintPath, 'utf8');
      const locked = [...new Set(lintSrc.match(/\.dh-[a-z0-9-]+/g) ?? [])].toSorted();
      if (locked.length > 0) {
        console.error(`  Locked CSS selectors (scripts/lint_game.mjs): ${locked.join(', ')}`);
      }
    }
  }
}
