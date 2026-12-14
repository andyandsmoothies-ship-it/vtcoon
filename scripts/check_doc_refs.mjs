#!/usr/bin/env node
/**
 * scripts/check_doc_refs.mjs — Lightweight Doc-Drift Guard.
 * Verifies that backticked repo file paths in GEMINI.md and docs/domain/*.md exist on disk.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PATH_RE = /`((?:packages|apps|scripts|tests|docs|\.agents)\/[A-Za-z0-9_.\-/]+)`/g;

function collectDocFiles(repoRoot) {
  const files = [];
  const gemini = path.join(repoRoot, 'GEMINI.md');
  if (fs.existsSync(gemini)) files.push(gemini);
  const domainDir = path.join(repoRoot, 'docs/domain');
  if (fs.existsSync(domainDir)) {
    for (const ent of fs.readdirSync(domainDir, { withFileTypes: true })) {
      if (ent.isFile() && ent.name.endsWith('.md')) {
        files.push(path.join(domainDir, ent.name));
      }
    }
  }
  return files;
}

export function checkDocRefs(repoRoot = process.cwd()) {
  const errors = [];
  for (const docPath of collectDocFiles(repoRoot)) {
    const relDoc = path.relative(repoRoot, docPath).replace(/\\/g, '/');
    const content = fs.readFileSync(docPath, 'utf8');
    const seen = new Set();
    for (const match of content.matchAll(PATH_RE)) {
      const ref = match[1].replace(/\/$/, '');
      if (!ref || ref.includes('*') || ref.includes('[') || seen.has(ref)) continue;
      seen.add(ref);
      const absRef = path.join(repoRoot, ref);
      if (!fs.existsSync(absRef)) {
        errors.push(`[DOC-DRIFT] ${relDoc}: missing referenced path '${ref}'.`);
      }
    }
  }
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const errors = checkDocRefs(process.cwd());
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('✅ [DOC-DRIFT] All referenced paths in GEMINI.md and docs/domain/*.md exist.');
}
