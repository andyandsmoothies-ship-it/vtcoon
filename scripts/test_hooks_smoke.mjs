#!/usr/bin/env node
/**
 * scripts/test_hooks_smoke.mjs — Portable Hook Smoke Verifier (Martinelli ADR-011 pattern).
 * Exercises .agents/scripts/use_case_guard.py with synthetic payloads without touching repo files.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function runHook(args, payload = {}) {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  const res = spawnSync(py, ['.agents/scripts/use_case_guard.py', ...args], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `Hook exited ${res.status}: ${res.stderr}`);
  return JSON.parse((res.stdout || '{}').trim() || '{}');
}

export function verifyHooksSmoke(repoRoot = process.cwd()) {
  if (!fs.existsSync(path.join(repoRoot, '.agents/scripts/use_case_guard.py'))) {
    throw new Error('[HOOK-SMOKE] Missing .agents/scripts/use_case_guard.py');
  }
  let strictRoles = true;
  const cfgPath = path.join(repoRoot, '.agents/harness.json');
  if (fs.existsSync(cfgPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      strictRoles = Boolean(cfg.strictRoleSplit ?? cfg.mode !== 'greenfield');
    } catch { strictRoles = true; }
  }

  const commitDeny = runHook(['--check-command'], { toolCall: { args: { CommandLine: 'git commit -m "x"' } } });
  assert.equal(commitDeny.decision, 'deny', 'Must deny git commit');

  const redirectDeny = runHook(['--check-command'], { toolCall: { args: { CommandLine: 'echo a > b.txt' } } });
  assert.equal(redirectDeny.decision, 'deny', 'Must deny shell redirect');

  const arrowAllow = runHook(['--check-command'], { toolCall: { args: { CommandLine: 'node -e "items.map(x => x.id)"' } } });
  assert.equal(arrowAllow.decision, 'allow', 'Must allow JS arrow => inside CLI snippet');

  const statusAllow = runHook(['--check-command'], { toolCall: { args: { CommandLine: 'git status' } } });
  assert.equal(statusAllow.decision, 'allow', 'Must allow read-only git status');

  const expectedRoleDecision = strictRoles ? 'deny' : 'allow';
  const qaRoleRes = runHook(['--role', 'qa-tester'], { toolCall: { args: { TargetFile: 'packages/sim/src/x.ts' } } });
  assert.equal(qaRoleRes.decision, expectedRoleDecision, `qa-tester prod decision mismatch (mode strictRoles=${strictRoles})`);

  const implRoleRes = runHook(['--role', 'implementer'], { toolCall: { args: { TargetFile: 'tests/x.test.ts' } } });
  assert.equal(implRoleRes.decision, expectedRoleDecision, `implementer test decision mismatch (mode strictRoles=${strictRoles})`);

  const stopEscaped = runHook(['--stop-gate'], { stop_hook_active: true });
  assert.equal(stopEscaped.decision, undefined, 'stop_hook_active=true must allow exit');

  const stopActiveSubagent = runHook(['--stop-gate'], { activeSubagents: 1 });
  assert.equal(stopActiveSubagent.decision, undefined, 'activeSubagents>0 must allow reactive wait');

  const stopShellLess = runHook(['--stop-gate', '--role', 'image-generator'], {});
  assert.equal(stopShellLess.decision, undefined, 'shell-less role must bypass --stop-gate');

  const stopReadOnlySession = runHook(['--stop-gate'], { session_id: 'smoke-readonly-session' });
  assert.equal(stopReadOnlySession.decision, undefined, 'read-only session with 0 touched repo code files must bypass --stop-gate');
}

if (Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  verifyHooksSmoke(process.cwd());
  console.log('✅ [HOOK-SMOKE] All 6 hook safety & role sandbox assertions passed.');
}
