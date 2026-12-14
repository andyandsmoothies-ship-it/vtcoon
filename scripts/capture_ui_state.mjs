#!/usr/bin/env node
/**
 * scripts/capture_ui_state.mjs — Portable Multi-Viewport Playwright UI Screenshot CLI.
 * Usage:
 *   node scripts/capture_ui_state.mjs --prefix=s69 --click=hero-select-dan_binh,btn-start
 *   node scripts/capture_ui_state.mjs --url=http://127.0.0.1:5173 --prefix=modal --wait=800
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.wav': 'audio/wav',
};

const VIEWPORTS = [
  { key: 'desktop_1280', width: 1280, height: 800, dpr: 1, mobile: false },
  { key: 'mobile_390x844', width: 390, height: 844, dpr: 2, mobile: true },
  { key: 'mobile_844x390', width: 844, height: 390, dpr: 2, mobile: true },
];

function parseArg(name, fallback = '') {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

function startStatic(distDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const clean = (req.url || '/').split('?')[0];
      const rel = clean === '/' ? 'index.html' : clean.replace(/^\/+/, '');
      const full = path.join(distDir, rel);
      const target = fs.existsSync(full) && fs.statSync(full).isFile() ? full : path.join(distDir, 'index.html');
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(target).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  const outDir = path.resolve(process.cwd(), parseArg('out', '.agents/tmp/screenshots'));
  const prefix = parseArg('prefix', 'ui_state');
  const distDir = path.resolve(process.cwd(), parseArg('dist', 'apps/web/dist'));
  const clicks = parseArg('click', '').split(',').map((s) => s.trim()).filter(Boolean);
  const waitMs = Math.max(0, Number(parseArg('wait', '500')) || 500);
  const seedFile = parseArg('seed-storage', '');
  const seedEntries = seedFile
    ? Object.entries(JSON.parse(fs.readFileSync(path.resolve(process.cwd(), seedFile), 'utf8')))
    : [];
  let url = parseArg('url', '');
  let server = null;

  if (!url) {
    if (!fs.existsSync(distDir)) throw new Error(`Missing dist directory: ${distDir} (build first or pass --url=...)`);
    const started = await startStatic(distDir);
    server = started.server;
    url = `http://127.0.0.1:${started.port}/`;
  }

  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const saved = [];
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: vp.dpr,
        hasTouch: vp.mobile,
        isMobile: vp.mobile,
      });
      const page = await ctx.newPage();
      if (seedEntries.length > 0) {
        await ctx.addInitScript((entries) => {
          for (const [k, v] of entries) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
        }, seedEntries);
      }
      await page.goto(url, { waitUntil: 'networkidle' });
      for (const id of clicks) {
        const sel = id.startsWith('#') || id.startsWith('.') || id.startsWith('[') ? id : `[data-testid="${id}"]`;
        await page.locator(sel).first().click();
        await page.waitForTimeout(200);
      }
      if (waitMs > 0) await page.waitForTimeout(waitMs);
      const file = path.join(outDir, `${prefix}_${vp.key}.png`);
      await page.screenshot({ path: file });
      saved.push(path.relative(process.cwd(), file).replace(/\\/g, '/'));
      await ctx.close();
    }
    console.log(`✅ [CAPTURE-UI] Saved ${saved.length} viewport(s): ${saved.join(', ')}`);
  } finally {
    await browser.close();
    if (server) server.close();
  }
}

void main();
