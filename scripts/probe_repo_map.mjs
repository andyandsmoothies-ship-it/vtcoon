#!/usr/bin/env node
/**
 * scripts/probe_repo_map.mjs — Station 0 Repository Map Prober for theuninked (Monorepo).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE_EXT_RE = /\.(ts|tsx|js|jsx|mjs|cjs|py)$/;
const EXPORT_RE = /export\s+(?:const|function|type|interface|class|enum)\s+([A-Za-z0-9_]+)/g;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'dist') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else if (CODE_EXT_RE.test(ent.name)) out.push(full);
  }
  return out;
}

export function buildRepoMap(repoRoot = process.cwd(), options = {}) {
  const roots = options.roots ?? ['packages', 'apps', 'src', 'tests', 'scripts', 'docs'];
  const summary = {};
  for (const r of roots) {
    const full = path.join(repoRoot, r);
    if (fs.existsSync(full)) summary[r] = walk(full).length;
  }

  const pkgPath = path.join(repoRoot, 'package.json');
  const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf8')) : {};
  const scripts = Object.keys(pkg.scripts || {}).toSorted();
  const deps = Object.keys(pkg.dependencies || {}).toSorted();
  const devDeps = Object.keys(pkg.devDependencies || {}).toSorted();

  const scanDir = options.dir ? [options.dir] : ['packages/sim/src', 'packages/content', 'apps/web/src', 'src'];
  const files = scanDir
    .flatMap((d) => walk(path.join(repoRoot, d)))
    .toSorted()
    .map((full) => {
      const rel = path.relative(repoRoot, full).replace(/\\/g, '/');
      const text = fs.readFileSync(full, 'utf8');
      const lines = text.split(/\r?\n/).length;
      const exports = [...text.matchAll(EXPORT_RE)].map((m) => m[1]);
      return { path: rel, lines, exportsCount: exports.length, topExports: exports.slice(0, 5) };
    });

  const grepMatches = [];
  if (options.grep) {
    const re = new RegExp(options.grep, 'g');
    const grepRoot = options.dir ? [options.dir] : ['packages', 'apps', 'src'];
    for (const full of grepRoot.flatMap((d) => walk(path.join(repoRoot, d))).toSorted()) {
      const rel = path.relative(repoRoot, full).replace(/\\/g, '/');
      const text = fs.readFileSync(full, 'utf8');
      const hits = [...new Set([...text.matchAll(re)].map((m) => m[0]))];
      if (hits.length > 0) grepMatches.push({ path: rel, hits });
    }
  }

  return { summary, scripts, deps, devDeps, files, grepMatches };
}

function findBraceEnd(lines, startIdx) {
  let depth = 0;
  let opened = false;
  for (let i = startIdx; i < lines.length; i++) {
    const clean = lines[i].replace(/\/\/.*$/, '');
    for (const ch of clean) {
      if (ch === '{') { depth += 1; opened = true; }
      else if (ch === '}' && opened && --depth <= 0) return i + 1;
    }
  }
  return lines.length;
}

function findIndentEnd(lines, startIdx) {
  const baseIndent = lines[startIdx].match(/^\s*/)[0].length;
  for (let i = startIdx + 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || t.startsWith('#')) continue;
    if (lines[i].match(/^\s*/)[0].length <= baseIndent) return i;
  }
  return lines.length;
}

/** Extracts compact symbol/block line ranges across TS/JS, Python, and CSS files. */
export function extractFileSymbols(content, filePath = 'file.ts') {
  const lines = content.split(/\r?\n/);
  const ext = path.extname(filePath).toLowerCase();
  const out = [];
  const skipKw = new Set(['if', 'for', 'while', 'switch', 'catch', 'else', 'return']);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (ext === '.py') {
      const pm = line.match(/^(\s*)(?:async\s+)?(?:def|class)\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (pm) out.push({ name: `${pm[1].length ? '  ' : ''}${pm[2]}`, startLine: i + 1, endLine: findIndentEnd(lines, i) });
      continue;
    }
    if (ext === '.css') {
      const cm = line.match(/^(@media[^{]+|\.[A-Za-z0-9_-][^{]*)\{/);
      if (cm) out.push({ name: cm[1].trim().slice(0, 64), startLine: i + 1, endLine: findBraceEnd(lines, i) });
      continue;
    }
    const decl = line.match(/^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function|class|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/)
      || line.match(/^(?:export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>/);
    if (decl) {
      out.push({ name: decl[1], startLine: i + 1, endLine: line.includes('{') ? findBraceEnd(lines, i) : i + 1 });
      continue;
    }
    const meth = line.match(/^\s{2}(?:(?:public|private|protected|static|readonly|async)\s+)*([A-Za-z_$][A-Za-z0-9_$]*)\s*\([^)]*\)\s*(?::[^{;]+)?\{/);
    if (meth && !skipKw.has(meth[1])) out.push({ name: `  .${meth[1]}()`, startLine: i + 1, endLine: findBraceEnd(lines, i) });
  }
  return out;
}

function parseArgs(argv) {
  const opts = { symbolFiles: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dir' && argv[i + 1]) opts.dir = argv[++i];
    else if (argv[i] === '--grep' && argv[i + 1]) opts.grep = argv[++i];
    else if (argv[i] === '--json') opts.json = true;
    else if (argv[i] === '--symbols') {
      while (i + 1 < argv.length && !argv[i + 1].startsWith('-')) opts.symbolFiles.push(argv[++i]);
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.symbolFiles.length > 0) {
    const out = opts.symbolFiles.map((f) => {
      const abs = path.resolve(process.cwd(), f);
      if (!fs.existsSync(abs)) return { file: f, missing: true, symbols: [] };
      const text = fs.readFileSync(abs, 'utf8');
      return { file: f, lines: text.split(/\r?\n/).length, symbols: extractFileSymbols(text, f) };
    });
    if (opts.json) { console.log(JSON.stringify(out, null, 2)); return; }
    for (const item of out) {
      if (item.missing) { console.log(`❌ Missing: ${item.file}`); continue; }
      console.log(`📌 ${item.file} (${item.lines}L, ${item.symbols.length} symbols):`);
      for (const s of item.symbols) console.log(`  L${s.startLine}-${s.endLine}\t${s.name}`);
    }
    return;
  }
  const map = buildRepoMap(process.cwd(), opts);
  if (opts.json) { console.log(JSON.stringify(map, null, 2)); return; }
  console.log('\n🗺️  [PROBE-REPO-MAP] Ground-Truth Repository Snapshot');
  console.log('Dirs:', Object.entries(map.summary).map(([k, v]) => `${k}(${v})`).join(' · '));
  console.log(`Deps (${map.deps.length}): ${map.deps.join(', ')}`);
  console.log(`DevDeps (${map.devDeps.length}): ${map.devDeps.join(', ')}`);
  console.log(`Scripts (${map.scripts.length}): ${map.scripts.join(', ')}`);
  if (map.grepMatches.length > 0) {
    console.log(`\n🔎 Grep matches (${map.grepMatches.length} files):`);
    for (const m of map.grepMatches) console.log(`  - ${m.path}: ${m.hits.join(', ')}`);
  } else {
    console.log(`\n📦 Indexed files (${map.files.length}):`);
    for (const f of map.files) console.log(`  - ${f.path} (${f.lines}L) -> ${f.topExports.join(', ')}`);
  }
}

if (Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
