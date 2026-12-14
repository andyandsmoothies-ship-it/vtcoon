#!/usr/bin/env node
/**
 * scripts/fast_prefilter.mjs — Universal Harness Kernel Mechanical Pre-Filter.
 * Reads `.agents/harness.json` (`mode: greenfield|production|brownfield`, `checks[]`)
 * so the same kernel works across Web, API, CLI, Mobile, and Game projects.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { auditLocTarget } from './check_loc.mjs';
import { verifyHooksSmoke } from './test_hooks_smoke.mjs';
import { lintMarkdownLinks } from './query_docs.mjs';
import { checkDocRefs } from './check_doc_refs.mjs';

const CODE_RE = /\.(ts|tsx|js|jsx|mjs)$/i;
const DIRTY_PATTERNS = [
  { re: /\bas\s+any\b/, label: 'Dirty cast `as any`' },
  { re: /\bas\s+unknown\s+as\b/, label: 'Dirty cast `as unknown as`' },
  { re: /@ts-ignore|@ts-expect-error/, label: 'TypeScript suppression' },
  { re: /\b(?:eslint-disable|oxlint-disable)\b/, label: 'Linter suppression' },
  { re: /\bdebugger\s*;/, label: 'Stray debugger;' },
];

/** Reads `.agents/harness.json` with safe portable defaults. */
export function readHarnessConfig(repoRoot = process.cwd()) {
  const defaults = { version: '2.1', mode: 'greenfield', preset: 'core', checks: [], strictScope: false, strictRoleSplit: false };
  try {
    const cfgPath = path.join(repoRoot, '.agents/harness.json');
    if (!fs.existsSync(cfgPath)) return defaults;
    return { ...defaults, ...JSON.parse(fs.readFileSync(cfgPath, 'utf8')) };
  } catch {
    return defaults;
  }
}

function normalizeCheckResult(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.violations)) return res.violations;
  if (Array.isArray(res?.errors)) return res.errors;
  return [];
}

/** Executes configured preset/domain check modules declared in `.agents/harness.json`. */
export async function runHarnessChecks(repoRoot = process.cwd(), cfg = readHarnessConfig(repoRoot)) {
  const failures = [];
  const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
  for (const entry of Array.isArray(cfg.checks) ? cfg.checks : []) {
    if (entry?.module && entry?.export) {
      const resolved = path.resolve(scriptsDir, entry.module);
      if (!fs.existsSync(resolved)) {
        failures.push(`[HARNESS-CHECK] Missing module '${entry.module}' for check '${entry.name ?? entry.export}'.`);
        continue;
      }
      const mod = await import(pathToFileURL(resolved).href);
      if (typeof mod[entry.export] !== 'function') {
        failures.push(`[HARNESS-CHECK] Missing export '${entry.export}' in '${entry.module}'.`);
        continue;
      }
      failures.push(...normalizeCheckResult(await mod[entry.export](repoRoot)));
    } else if (entry?.command) {
      try {
        execSync(entry.command, { stdio: 'inherit', cwd: repoRoot });
      } catch {
        failures.push(`[HARNESS-CHECK] Command '${entry.command}' failed.`);
      }
    }
  }
  return failures;
}

function collectProdAndTestFiles(repoRoot) {
  const out = [];
  for (const dir of ['packages', 'apps', 'src', 'tests']) {
    const abs = path.join(repoRoot, dir);
    if (!fs.existsSync(abs)) continue;
    const stack = [abs];
    while (stack.length) {
      const cur = stack.pop();
      for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
        if (ent.name === 'node_modules' || ent.name === 'dist' || ent.name === '.git') continue;
        const full = path.join(cur, ent.name);
        if (ent.isDirectory()) stack.push(full);
        else if (CODE_RE.test(ent.name)) out.push(full);
      }
    }
  }
  return out;
}

function collectChangedCodeFiles(repoRoot) {
  try {
    const out = execSync('git status --porcelain -uall', { encoding: 'utf8', cwd: repoRoot });
    const files = [];
    for (const rawLine of out.split(/\r?\n/)) {
      if (!rawLine.trim() || rawLine[0] === 'D' || rawLine[1] === 'D') continue;
      const rel = rawLine.slice(3).trim().split('->').pop().trim().replace(/^"|"$/g, '').replace(/\\/g, '/');
      if (/^(?:packages|apps|src|tests)\//.test(rel) && CODE_RE.test(rel)) {
        const abs = path.resolve(repoRoot, rel);
        if (fs.existsSync(abs)) files.push(abs);
      }
    }
    return files;
  } catch {
    return collectProdAndTestFiles(repoRoot);
  }
}

function runOptionalTool(repoRoot, binName, cmd, failures) {
  const binPath = path.join(repoRoot, 'node_modules', '.bin', process.platform === 'win32' ? `${binName}.cmd` : binName);
  if (!fs.existsSync(binPath)) return;
  try {
    execSync(cmd, { stdio: 'inherit', cwd: repoRoot });
  } catch {
    failures.push(`[TOOL-GATE] '${cmd}' failed.`);
  }
}

function walkByExt(repoRoot, dirs, extRe) {
  const out = [];
  for (const dir of dirs) {
    const abs = path.join(repoRoot, dir);
    if (!fs.existsSync(abs)) continue;
    const stack = [abs];
    while (stack.length) {
      const cur = stack.pop();
      for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
        if (ent.name === 'node_modules' || ent.name === 'dist' || ent.name === '.git') continue;
        const full = path.join(cur, ent.name);
        if (ent.isDirectory()) stack.push(full);
        else if (extRe.test(ent.name)) out.push(full);
      }
    }
  }
  return out;
}

export function lintCssFontFloor(repoRoot) {
  const errors = [];
  const sub11Re = /font-size:\s*(?:(?:[0-9]|10(?:\.\d+)?)px|0\.[0-6]\d*rem)\b/;
  for (const file of walkByExt(repoRoot, ['apps', 'packages', 'src'], /\.css$/i)) {
    const rel = path.relative(repoRoot, file).replace(/\\/g, '/');
    fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, idx) => {
      if (sub11Re.test(line)) {
        errors.push(`[CSS-FONT-FLOOR] ${rel}:${idx + 1} sub-11px font-size (${line.trim()}); use >= 11px or max(11px, ...). Because: docs/domain/art_pipeline_and_typography_spec.md`);
      }
    });
  }
  return errors;
}

export function lintOrphanCssClasses(repoRoot, prefixes = [], allowlist = []) {
  if (!Array.isArray(prefixes) || prefixes.length === 0) return [];
  const allow = new Set(allowlist);
  const defined = new Set();
  for (const cssFile of walkByExt(repoRoot, ['apps', 'packages', 'src'], /\.css$/i)) {
    const css = fs.readFileSync(cssFile, 'utf8');
    for (const m of css.matchAll(/\.([a-z][a-z0-9_-]*)/gi)) defined.add(m[1]);
  }
  const e2eText = walkByExt(repoRoot, ['tests'], /\.(ts|tsx|js|mjs)$/i)
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n');
  const testRe = /\.(test|spec)\.(ts|tsx|js|jsx|mjs)$/i;
  const prefRe = new RegExp(`\\b((?:${prefixes.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})[a-z0-9-]+)\\b`, 'g');
  const errors = [];
  for (const file of walkByExt(repoRoot, ['apps', 'packages', 'src'], /\.(tsx|jsx)$/i)) {
    if (testRe.test(file)) continue;
    const rel = path.relative(repoRoot, file).replace(/\\/g, '/');
    const src = fs.readFileSync(file, 'utf8');
    const seen = new Set();
    for (const m of src.matchAll(/\bclass(?:Name)?\s*=\s*(?:"([^"]+)"|'([^']+)'|\{`([^`]+)`\})/g)) {
      const raw = (m[1] ?? m[2] ?? m[3] ?? '').replace(/[^\s"'`]*\$\{[^}]*\}[^\s"'`]*/g, ' ');
      for (const hit of raw.matchAll(prefRe)) {
        const cls = hit[1];
        if (seen.has(cls) || defined.has(cls) || allow.has(cls) || e2eText.includes(cls)) continue;
        seen.add(cls);
        errors.push(`[ORPHAN-CSS-CLASS] ${rel}: class '${cls}' has 0 CSS definitions. Because: docs/domain/design.md`);
      }
    }
  }
  return errors;
}

export function lintDeadExports(repoRoot, allowlist = []) {
  const allow = new Set(allowlist);
  const testRe = /\.(test|spec)\.(ts|tsx|js|jsx|mjs)$/i;
  const barrelRe = /^index\.(ts|tsx|js|mjs)$/i;
  const prodFiles = walkByExt(repoRoot, ['packages', 'apps', 'src', 'scripts'], CODE_RE).filter((f) => !testRe.test(f));
  const texts = new Map(prodFiles.map((f) => [f, fs.readFileSync(f, 'utf8')]));
  const errors = [];
  for (const [file, src] of texts) {
    const rel = path.relative(repoRoot, file).replace(/\\/g, '/');
    if (rel.startsWith('scripts/') || barrelRe.test(path.basename(file))) continue;
    for (const m of src.matchAll(/^export\s+(?:async\s+)?function\s+([a-zA-Z0-9_$]+)/gm)) {
      const name = m[1];
      if (allow.has(name) || allow.has(`${rel}:${name}`)) continue;
      const re = new RegExp(`\\b${name}\\b`, 'g');
      let refs = 0;
      for (const [other, otherSrc] of texts) {
        if (barrelRe.test(path.basename(other))) continue;
        const hits = (otherSrc.match(re) ?? []).length;
        refs += other === file ? Math.max(0, hits - 1) : hits;
        if (refs > 0) break;
      }
      if (refs === 0) errors.push(`[DEAD-EXPORT] ${rel}: exported function '${name}' has 0 production references. Because: GEMINI.md#2-project-harness-iron-laws`);
    }
  }
  return errors;
}

async function main() {
  const repoRoot = process.cwd();
  const cfg = readHarnessConfig(repoRoot);
  const failures = [];
  const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith('-')));
  const changedOnly = flags.has('--changed') || (cfg.mode === 'greenfield' && !flags.has('--strict') && flags.has('--auto'));
  const targets = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  const codeFiles = targets.length > 0
    ? targets.map((t) => path.resolve(repoRoot, t))
    : (changedOnly ? collectChangedCodeFiles(repoRoot) : collectProdAndTestFiles(repoRoot));

  const activeCodeDirs = ['packages/sim/src', 'apps/web/src', 'src'].filter((d) => fs.existsSync(path.join(repoRoot, d)));
  if (!changedOnly && activeCodeDirs.length > 0 && codeFiles.length === 0) {
    failures.push(`[BLIND-SENSOR] Active source dir(s) (${activeCodeDirs.join(', ')}) contain 0 scanned code files. Because: docs/PRINCIPLES.md#Sensor-Coverage-Matrix`);
  }

  try {
    verifyHooksSmoke(repoRoot);
  } catch (err) {
    failures.push(err instanceof Error ? err.message : String(err));
  }

  const ssotFiles = ['GEMINI.md', 'docs/epics/_epic_ledger.md', 'docs/epics/sutra_sonha/_epic_ledger.md'].filter((f) => fs.existsSync(path.join(repoRoot, f)));
  for (const f of [...ssotFiles.map((s) => path.join(repoRoot, s)), ...codeFiles]) {
    const res = auditLocTarget(f);
    if (res.status === 'OVER_CEILING') {
      failures.push(`[LOC-CEILING] ${path.relative(repoRoot, f)}: ${res.totalLines}L / ${res.kb}KB exceeds ${res.rule.name} limit. Because: docs/PRINCIPLES.md#Hot-vs-Cold-SSOT`);
    }
  }

  const orphanTestRe = /(?:from\s+|import\s*\(|import\.meta\.glob\s*\(|readFileSync\s*\()[^;\n]*(?:src\/|packages\/|apps\/|scripts\/|@theuninked\/)|path\.resolve\([^;\n]*['"](?:src|packages|apps|scripts)['"]/;
  for (const f of codeFiles) {
    if (!fs.existsSync(f)) continue;
    const rel = path.relative(repoRoot, f).replace(/\\/g, '/');
    const content = fs.readFileSync(f, 'utf8');
    if (/\.(test|spec)\.(ts|tsx|js|mjs)$/.test(rel) && !orphanTestRe.test(content)) {
      failures.push(`[NO-ORPHAN-TEST | PRINCIPLES#13] ${rel}: test file imports 0 real src/packages/apps/scripts modules. Because: docs/PRINCIPLES.md`);
    }
    content.split(/\r?\n/).forEach((line, idx) => {
      for (const p of DIRTY_PATTERNS) {
        if (p.re.test(line)) failures.push(`[IRON-LAW] ${rel}:${idx + 1} ${p.label}. Because: GEMINI.md#2-project-harness-iron-laws`);
      }
    });
  }

  failures.push(...await runHarnessChecks(repoRoot, cfg));
  failures.push(...lintCssFontFloor(repoRoot));
  failures.push(...lintOrphanCssClasses(repoRoot, Array.isArray(cfg.cssClassPrefixes) ? cfg.cssClassPrefixes : [], Array.isArray(cfg.cssClassAllowlist) ? cfg.cssClassAllowlist : []));
  failures.push(...lintDeadExports(repoRoot, Array.isArray(cfg.deadExportAllowlist) ? cfg.deadExportAllowlist : []));
  failures.push(...lintMarkdownLinks(repoRoot));
  failures.push(...checkDocRefs(repoRoot));

  if (fs.existsSync(path.join(repoRoot, 'tsconfig.json'))) {
    runOptionalTool(repoRoot, 'tsc', 'npx tsc -b --noEmit', failures);
  }
  if (codeFiles.length > 0) {
    runOptionalTool(repoRoot, 'oxlint', 'npx oxlint --deny-warnings', failures);
  }

  if (failures.length > 0) {
    console.error(`❌ [PREFILTER:${cfg.mode}] ${failures.length} failure(s):`);
    failures.forEach((f) => console.error(`  - ${f}`));
    process.exit(1);
  }
  fs.mkdirSync(path.join(repoRoot, '.agents/tmp'), { recursive: true });
  fs.writeFileSync(
    path.join(repoRoot, '.agents/tmp/last_prefilter_pass.json'),
    JSON.stringify({ ok: true, mode: cfg.mode, preset: cfg.preset, ts: Date.now(), checked: codeFiles.length }),
  );
  console.log(`✅ [PREFILTER:${cfg.mode}/${cfg.preset}] Passed (${ssotFiles.length} Hot SSOT + ${codeFiles.length} code/test file(s) + hooks smoke checked).`);
}

if (Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main();
}
