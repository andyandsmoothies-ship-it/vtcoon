#!/usr/bin/env node

/**
 * scripts/query_docs.mjs
 *
 * Portable, 0-dependency CLI for querying large Markdown/SSOT/Ledger files
 * without loading full files into AI context.
 *
 * Usage:
 *   node scripts/query_docs.mjs outline <file.md>
 *   node scripts/query_docs.mjs section <file.md> <query>
 *   node scripts/query_docs.mjs ledger <ledger.md> [--recent 5]
 *   node scripts/query_docs.mjs blobs <dir_or_file> [--max-line 500]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function formatKB(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function getMarkdownOutline(content) {
  const lines = content.split(/\r?\n/);
  const headings = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = line.match(/^(#{1,4})\s+(.+)$/);
    if (match) {
      headings.push({ level: match[1].length, title: match[2].trim(), startLine: i + 1 });
    }
  }

  return headings.map((h, idx) => {
    const endLine = idx + 1 < headings.length ? headings[idx + 1].startLine - 1 : lines.length;
    const sliceText = lines.slice(h.startLine - 1, endLine).join('\n');
    return {
      ...h,
      endLine,
      lineCount: endLine - h.startLine + 1,
      kb: Number((Buffer.byteLength(sliceText, 'utf8') / 1024).toFixed(1)),
    };
  });
}

export function queryMarkdownSection(content, query) {
  const lines = content.split(/\r?\n/);
  const needle = query.toLowerCase();
  const outline = getMarkdownOutline(content);

  const matchedSections = outline.filter((h) => h.title.toLowerCase().includes(needle));
  if (matchedSections.length > 0) {
    return matchedSections.map((s) => ({
      header: `${'#'.repeat(s.level)} ${s.title} (L${s.startLine}-L${s.endLine}, ${s.kb} KB)`,
      body: lines.slice(s.startLine - 1, Math.min(s.endLine, s.startLine + 149)).join('\n'),
      truncated: s.endLine - s.startLine + 1 > 150,
    }));
  }

  const hits = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].toLowerCase().includes(needle)) {
      const from = Math.max(0, i - 3);
      const to = Math.min(lines.length, i + 12);
      hits.push({
        header: `Match at L${i + 1}`,
        body: lines.slice(from, to).join('\n'),
        truncated: false,
      });
      if (hits.length >= 5) break;
    }
  }
  return hits;
}

export function extractHotLedgerView(content, recentCount = 5) {
  const lines = content.split(/\r?\n/);
  const out = [];
  const tableRows = [];
  let inSliceTable = false;

  for (const line of lines) {
    const isTableSep = /^\|\s*:?---/.test(line);
    const isTableRow = line.trim().startsWith('|');

    if (!inSliceTable && isTableRow && /slice/i.test(line)) {
      inSliceTable = true;
      out.push(line);
      continue;
    }
    if (inSliceTable) {
      if (isTableSep) {
        out.push(line);
        continue;
      }
      if (isTableRow) {
        tableRows.push(line);
        continue;
      }
      inSliceTable = false;
      const kept = tableRows.slice(-recentCount);
      if (tableRows.length > kept.length) {
        out.push(`| *(... ${tableRows.length - kept.length} earlier slices omitted — use \`history_archive.md\` or \`--recent N\`)* | | | | |`);
      }
      out.push(...kept);
    }
    out.push(line);
  }

  if (inSliceTable && tableRows.length > 0) {
    out.push(...tableRows.slice(-recentCount));
  }
  return out.join('\n');
}

export function scanSingleLineBlobs(targetPath, maxLineChars = 500) {
  const blobs = [];
  const walk = (p) => {
    if (!fs.existsSync(p)) return;
    const stat = fs.statSync(p);
    if (stat.isDirectory()) {
      const name = path.basename(p);
      if (name === 'node_modules' || name === '.git' || name === 'dist' || name === 'raw_inputs') return;
      for (const entry of fs.readdirSync(p)) walk(path.join(p, entry));
      return;
    }
    if (!/\.(md|ts|tsx|js|mjs|py|cs|dart|go|json)$/i.test(p)) return;
    const text = fs.readFileSync(p, 'utf8');
    const lines = text.split(/\r?\n/);
    let maxLen = 0;
    let maxIdx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > maxLen) {
        maxLen = lines[i].length;
        maxIdx = i + 1;
      }
    }
    if (maxLen > maxLineChars) {
      blobs.push({
        file: path.relative(process.cwd(), p).replace(/\\/g, '/'),
        kb: Number((stat.size / 1024).toFixed(1)),
        lines: lines.length,
        maxLineChars: maxLen,
        line: maxIdx,
      });
    }
  };
  walk(path.resolve(process.cwd(), targetPath));
  return blobs;
}

function collectActiveMarkdownFiles(repoRoot) {
  const out = [];
  for (const name of ['GEMINI.md', 'AGENTS.md', 'CLAUDE.md', 'README.md', 'PRODUCT.md']) {
    const abs = path.join(repoRoot, name);
    if (fs.existsSync(abs)) out.push(abs);
  }
  const walkMd = (dir, skipDirs) => {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skipDirs.has(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walkMd(full, skipDirs);
      else if (ent.name.endsWith('.md')) out.push(full);
    }
  };
  walkMd(path.join(repoRoot, 'docs'), new Set(['reports', 'archive', 'raw_inputs', 'node_modules']));
  const skillsDir = path.join(repoRoot, '.agents/skills');
  if (fs.existsSync(skillsDir)) {
    for (const ent of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const skillFile = path.join(skillsDir, ent.name, 'SKILL.md');
      if (fs.existsSync(skillFile)) out.push(skillFile);
    }
  }
  return out;
}

/** Validates relative local links inside active governance & domain Markdown files. */
export function lintMarkdownLinks(repoRoot = process.cwd(), options = {}) {
  const files = options.files ?? collectActiveMarkdownFiles(repoRoot);
  const errors = [];
  const skipScheme = /^(?:https?:|mailto:|file:|conversation:|#)/i;
  for (const abs of files) {
    if (!fs.existsSync(abs)) continue;
    const rel = path.relative(repoRoot, abs).replace(/\\/g, '/');
    const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
    let inFence = false;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim().startsWith('```')) { inFence = !inFence; continue; }
      if (inFence) continue;
      const cleaned = lines[i].replace(/`[^`]*`/g, '');
      for (const m of cleaned.matchAll(/\[[^\]]+\]\(([^)\s]+)\)/g)) {
        const href = m[1];
        if (skipScheme.test(href)) continue;
        const rawPath = href.split('#')[0];
        if (!rawPath) continue;
        let decoded = rawPath;
        try { decoded = decodeURIComponent(rawPath); } catch { /* keep raw */ }
        const target = decoded.startsWith('/') ? path.join(repoRoot, decoded.slice(1)) : path.resolve(path.dirname(abs), decoded);
        if (!fs.existsSync(target)) errors.push(`[DOC-LINK] ${rel}:${i + 1} broken link '${href}'`);
      }
    }
  }
  return errors;
}

function runCli(args = process.argv.slice(2)) {
  const [cmd, fileArg, ...rest] = args;
  if (cmd === 'links') {
    const errors = lintMarkdownLinks(process.cwd(), fileArg ? { files: [path.resolve(process.cwd(), fileArg)] } : {});
    if (errors.length > 0) {
      errors.forEach((e) => console.error(`❌ ${e}`));
      process.exit(1);
    }
    console.log('✅ [DOC-LINKS] All active Markdown links resolved.');
    return;
  }
  if (!cmd || !fileArg) {
    console.log('Usage: node scripts/query_docs.mjs <outline|section|ledger|blobs|links> [path] [query|--recent N|--max-line N]');
    process.exit(0);
  }
  const abs = path.resolve(process.cwd(), fileArg);
  if (!fs.existsSync(abs)) {
    console.error(`❌ Path not found: ${fileArg}`);
    process.exit(1);
  }

  if (cmd === 'blobs') {
    const idx = rest.indexOf('--max-line');
    const maxLine = idx >= 0 ? Number(rest[idx + 1]) || 500 : 500;
    const found = scanSingleLineBlobs(fileArg, maxLine);
    console.log(found.length === 0 ? `✔️ No single-line blobs > ${maxLine} chars.` : JSON.stringify(found, null, 2));
    return;
  }

  const stat = fs.statSync(abs);
  const content = fs.readFileSync(abs, 'utf8');
  console.log(`📄 ${fileArg} (${formatKB(stat.size)}, ${content.split(/\r?\n/).length} lines)\n`);

  if (cmd === 'outline') {
    for (const h of getMarkdownOutline(content)) {
      console.log(`${'  '.repeat(h.level - 1)}- L${h.startLine}-${h.endLine} (${h.kb} KB): ${h.title}`);
    }
    return;
  }
  if (cmd === 'section') {
    const q = rest.join(' ').trim();
    if (!q) {
      console.error('❌ Missing search query.');
      process.exit(1);
    }
    const matches = queryMarkdownSection(content, q);
    if (matches.length === 0) {
      console.log(`ℹ️ No section or line matched "${q}".`);
      return;
    }
    for (const m of matches) {
      console.log(`=== ${m.header} ===\n${m.body}${m.truncated ? '\n... [truncated at 150 lines]' : ''}\n`);
    }
    return;
  }
  if (cmd === 'ledger') {
    const idx = rest.indexOf('--recent');
    const recent = idx >= 0 ? Number(rest[idx + 1]) || 5 : 5;
    console.log(extractHotLedgerView(content, recent));
    return;
  }
  console.error(`❌ Unknown command: ${cmd}`);
  process.exit(1);
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) runCli();
