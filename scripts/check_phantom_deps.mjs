#!/usr/bin/env node
/**
 * scripts/check_phantom_deps.mjs — Monorepo Phantom Dependency Guard for theuninked.
 */
import fs from 'node:fs';
import path from 'node:path';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';

const BUILTINS = new Set(builtinModules.flatMap((m) => [m, m.replace(/^node:/, '')]));
const CODE_EXT_RE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const IMPORT_SPEC_RE =
  /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const VALID_PKG_RE = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i;

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\r\n]*/g, '$1');
}

export function normalizePackageName(specifier) {
  if (!specifier || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('#')) return null;
  if (specifier.startsWith('node:') || specifier.startsWith('@/')) return null;
  if (specifier.startsWith('@')) {
    const [scope, name] = specifier.split('/');
    const full = scope && name ? `${scope}/${name}` : null;
    return full && VALID_PKG_RE.test(full) ? full : null;
  }
  const [pkg] = specifier.split('/');
  if (!pkg || BUILTINS.has(pkg) || !VALID_PKG_RE.test(pkg)) return null;
  return pkg;
}

export function extractBarePackageNames(source) {
  const pkgs = new Set();
  for (const m of stripComments(source).matchAll(IMPORT_SPEC_RE)) {
    const pkg = normalizePackageName(m[1] || m[2] || m[3]);
    if (pkg) pkgs.add(pkg);
  }
  return [...pkgs].toSorted();
}

function collectFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'dist') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) collectFiles(full, out);
    else if (CODE_EXT_RE.test(ent.name)) out.push(full);
  }
  return out;
}

function readDeps(pkgJsonPath) {
  if (!fs.existsSync(pkgJsonPath)) return [];
  const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  return ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']
    .flatMap((k) => Object.keys(pkg[k] || {}));
}

export function collectWorkspaceTargets(repoRoot = process.cwd()) {
  const targets = [];
  const rootPkg = path.join(repoRoot, 'package.json');
  const rootDeps = new Set(readDeps(rootPkg));
  for (const wsRoot of ['packages', 'apps']) {
    const base = path.join(repoRoot, wsRoot);
    if (!fs.existsSync(base)) continue;
    for (const ent of fs.readdirSync(base, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const wsDir = path.join(base, ent.name);
      const wsPkg = path.join(wsDir, 'package.json');
      const pkgObj = fs.existsSync(wsPkg) ? JSON.parse(fs.readFileSync(wsPkg, 'utf8')) : null;
      if (pkgObj?.name) rootDeps.add(pkgObj.name);
      const localDeps = new Set([...rootDeps, ...readDeps(wsPkg)]);
      for (const f of collectFiles(path.join(wsDir, 'src'))) {
        targets.push({ path: path.relative(repoRoot, f).replace(/\\/g, '/'), content: fs.readFileSync(f, 'utf8'), deps: localDeps });
      }
    }
  }
  for (const f of collectFiles(path.join(repoRoot, 'src'))) {
    targets.push({ path: path.relative(repoRoot, f).replace(/\\/g, '/'), content: fs.readFileSync(f, 'utf8'), deps: rootDeps });
  }
  return targets;
}

export function checkPhantomDeps(repoRoot = process.cwd()) {
  if (!fs.existsSync(path.join(repoRoot, 'package.json'))) {
    return { skipped: true, errors: [], scanned: 0 };
  }
  const targets = collectWorkspaceTargets(repoRoot);
  const errors = [];
  for (const t of targets) {
    for (const pkg of extractBarePackageNames(t.content)) {
      if (!t.deps.has(pkg)) errors.push(`[PHANTOM-DEP] ${t.path} imports undeclared '${pkg}'`);
    }
  }
  return { skipped: false, errors, scanned: targets.length };
}

function main() {
  const res = checkPhantomDeps(process.cwd());
  if (res.skipped) {
    console.log('ℹ️ [PHANTOM-DEP] No root package.json yet (pre-code Gói A) — skipped cleanly.');
    return;
  }
  if (res.errors.length > 0) {
    console.error(`❌ [PHANTOM-DEP] Found ${res.errors.length} undeclared import(s):`);
    res.errors.forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }
  console.log(`✅ [PHANTOM-DEP] ${res.scanned} file(s) verified — 0 phantom dependencies.`);
}

if (Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
