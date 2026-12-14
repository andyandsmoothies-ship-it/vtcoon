#!/usr/bin/env node
/**
 * scripts/check_evidence.mjs — Portable Station 4 Evidence Auditor.
 * Verifies challenge resolution, active plan hygiene, UI screenshots/reviews, & asset budgets.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { auditPlanMarkdown } from './audit_plan.mjs';

const budgetsModPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check_budgets.mjs');
const checkBudgets = fs.existsSync(budgetsModPath)
  ? (await import('./check_budgets.mjs')).checkBudgets
  : () => ({ errors: [], shellInfo: 'n/a' });

function findNewest(dir, pred) {
  if (!fs.existsSync(dir)) return null;
  const items = fs.readdirSync(dir).filter(pred).map((n) => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs }));
  return items.length ? items.toSorted((a, b) => b.t - a.t)[0].n : null;
}

function uiOrRenderChanged(repoRoot) {
  try {
    const out = execSync('git status --porcelain -uall', { encoding: 'utf8', cwd: repoRoot });
    return out.split(/\r?\n/).some((l) => /(?:apps\/[^/]+\/src|apps\/[^/]+\/public\/assets|src\/(?:components|ui)|assets\/|shaders\/)/.test(l));
  } catch {
    return false;
  }
}

function listModifiedPlanFiles(repoRoot) {
  try {
    const out = execSync('git status --porcelain -uall', { encoding: 'utf8', cwd: repoRoot });
    const plans = [];
    for (const line of out.split(/\r?\n/)) {
      if (!line.trim() || line[0] === 'D' || line[1] === 'D') continue;
      const target = line.slice(3).trim().split('->').pop().trim().replace(/^"|"$/g, '').replace(/\\/g, '/');
      if (/^\.agents\/plans\/PLAN_.*\.md$/i.test(target) && fs.existsSync(path.join(repoRoot, target))) {
        plans.push(target);
      }
    }
    return plans;
  } catch {
    return [];
  }
}

export function auditChallengeResolution(content, fileName = 'PLAN_CHALLENGE.md') {
  if (!/\bCHALLENGE_FOUND\b/i.test(content)) return { ok: true };
  const hasFinalClear = /\bFinal(?:\s+[A-Za-z-]+)?\s+(?:Verdict|Disposition)\b[^\r\n]*\b(?:CLEAN|PROCEED|PASS(?:_WITH_MITIGATIONS_APPLIED)?|MITIGATED_AND_RESOLVED|RESOLVED|0\s+Blocking)\b/i.test(content);
  const hasResolutionSection = /^##+\s*(?:RESOLUTION|REMEDIATION)\b[\s\S]*\b(?:RESOLVED|FIXED|CLOSED|CLEAN|PROCEED|PASS|0\s+Blocking)\b/im.test(content);
  if (hasFinalClear || hasResolutionSection) return { ok: true };
  return {
    ok: false,
    error: `[UNRESOLVED_CHALLENGE_BLOCKER] ${fileName} reports CHALLENGE_FOUND without closure (add 'Final Verdict: MITIGATED_AND_RESOLVED' or '## RESOLUTION' with 'RESOLVED').`,
  };
}

export function evaluateEvidence(repoRoot = process.cwd(), options = {}) {
  const sliceId = (options.sliceId ?? '').trim();
  const shortId = sliceId.match(/^(S\d+[A-Z]?|IMP\d+)/i)?.[1] ?? '';
  const matchesSlice = (f) => {
    if (!sliceId) return true;
    const low = f.toLowerCase();
    if (low.includes(sliceId.toLowerCase())) return true;
    if (!shortId) return false;
    return new RegExp(`(?:^|[_-])${shortId.toLowerCase()}(?:[_.-]|$)`, 'i').test(low);
  };
  const errors = [];
  const auditDir = path.join(repoRoot, '.agents/audit');
  const reportsDir = path.join(repoRoot, 'docs/reports/slices');
  const shotsDir = path.join(repoRoot, 'docs/reports/screenshots');

  const challengeFile = findNewest(
    auditDir,
    (f) => (f.startsWith('PLAN_CHALLENGE_') || f.startsWith('CHALLENGE_')) && f.endsWith('.md') && matchesSlice(f),
  );
  const reportFile = findNewest(reportsDir, (f) => f.endsWith('_report.md') && matchesSlice(f));
  if (!challengeFile) {
    errors.push(`[MISSING_ADVERSARIAL_CHALLENGE] Expected .agents/audit/(PLAN_)?CHALLENGE_*.md${sliceId ? ` matching '${sliceId}'` : ''}`);
  } else {
    const chAudit = auditChallengeResolution(fs.readFileSync(path.join(auditDir, challengeFile), 'utf8'), challengeFile);
    if (!chAudit.ok) errors.push(chAudit.error);
  }
  if (!reportFile) {
    errors.push(`[MISSING_SLICE_REPORT] Expected docs/reports/slices/*_report.md${sliceId ? ` matching '${sliceId}'` : ''}`);
  }

  const planFiles = options.planFiles ?? listModifiedPlanFiles(repoRoot);
  for (const relPlan of planFiles) {
    const fullPlan = path.resolve(repoRoot, relPlan);
    if (!fs.existsSync(fullPlan)) continue;
    const planRes = auditPlanMarkdown(fs.readFileSync(fullPlan, 'utf8'), repoRoot, { postImpl: true });
    for (const err of planRes.errors) {
      errors.push(`[PLAN_AUDIT] ${relPlan}: ${err}`);
    }
  }

  let uiReviewFile = null;
  if (options.checkUi ?? uiOrRenderChanged(repoRoot)) {
    uiReviewFile = findNewest(auditDir, (f) => f.startsWith('UI_CRAFT_REVIEW_') && f.endsWith('.md') && matchesSlice(f));
    if (!uiReviewFile) {
      errors.push(`[MISSING_UI_CRAFT_REVIEW] UI/Render changed without .agents/audit/UI_CRAFT_REVIEW_*.md${sliceId ? ` matching '${sliceId}'` : ''}`);
    } else if (!/disposition:\s*ship\b/i.test(fs.readFileSync(path.join(auditDir, uiReviewFile), 'utf8'))) {
      errors.push(`[UI_REVIEW_NOT_SHIP] ${uiReviewFile} lacks 'disposition: ship'.`);
    }
    const tmpShotsDir = path.join(repoRoot, '.agents/tmp/screenshots');
    const shots = [shotsDir, tmpShotsDir]
      .filter((d) => fs.existsSync(d))
      .flatMap((d) => fs.readdirSync(d).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)));
    const hasDesktop = shots.some((f) => /desktop|1280|1440|1920/i.test(f));
    const hasMobile = shots.some((f) => /mobile|safari|390|375|412/i.test(f));
    if (!hasDesktop || !hasMobile) {
      errors.push(`[MISSING_SCREENSHOTS] UI/Render changes require BOTH desktop and mobile screenshots (desktop=${hasDesktop}, mobile=${hasMobile}).`);
    }
  }

  const shouldCheckBudgets = options.checkBudgets ?? true;
  const budgetRes = shouldCheckBudgets ? checkBudgets(repoRoot) : { errors: [], shellInfo: 'skipped' };
  errors.push(...budgetRes.errors);

  return { ok: errors.length === 0, errors, challengeFile, reportFile, uiReviewFile, shellInfo: budgetRes.shellInfo };
}

export function isEvidenceRequired(repoRoot = process.cwd(), cliArgs = []) {
  if (cliArgs.includes('--strict') || cliArgs.some((a) => !a.startsWith('-'))) return true;
  try {
    const cfgPath = path.join(repoRoot, '.agents/harness.json');
    if (!fs.existsSync(cfgPath)) return true;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (cfg?.mode === 'greenfield' && cfg?.strictEvidence !== true) return false;
    return true;
  } catch {
    return true;
  }
}

function main() {
  const cliArgs = process.argv.slice(2);
  if (!isEvidenceRequired(process.cwd(), cliArgs)) {
    console.log('✅ [CHECK-EVIDENCE] Greenfield mode active (strictEvidence=false) — slice report & challenge optional until Phase 1.');
    return;
  }
  const sliceId = cliArgs.find((a) => !a.startsWith('-'))?.trim() || '';
  const res = evaluateEvidence(process.cwd(), { sliceId });
  if (!res.ok) {
    console.error(`❌ [CHECK-EVIDENCE] ${res.errors.length} gap(s):`);
    res.errors.forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }
  console.log(`✅ [CHECK-EVIDENCE] Verified${sliceId ? ` [${sliceId}]` : ' (latest)'}: challenge=${res.challengeFile}, report=${res.reportFile}${res.uiReviewFile ? `, ui=${res.uiReviewFile}` : ''}, shell=${res.shellInfo}.`);
}

if (Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
