import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionInputs, normaliseIssueKey, prFromInputs } from '../src/lib/jira-issue.js';
import { DEMO_LABEL, DEMO_PLAN } from '../src/lib/seed-demo.js';
import { triagePr, listBlockers } from '../src/actions/triage-actions.js';

test('action inputs accept direct and payload-wrapped shapes', () => {
  assert.equal(actionInputs({ issueKey: 'PRT-2' }).issueKey, 'PRT-2');
  assert.equal(actionInputs({ payload: { issueKey: 'PRT-3' } }).issueKey, 'PRT-3');
  assert.deepEqual(actionInputs(null), {});
});

test('issue keys normalise to upper case', () => {
  assert.equal(normaliseIssueKey(' prt-2 '), 'PRT-2');
  assert.equal(normaliseIssueKey(undefined), '');
});

test('missing PR evidence stays missing, never invented', () => {
  assert.equal(prFromInputs({}), null);
  assert.equal(prFromInputs({ linesChanged: '', filesChanged: null }), null);
  assert.deepEqual(prFromInputs({ linesChanged: 80, filesChanged: 3, checks: 'PASSING' }), {
    linesChanged: 80,
    filesChanged: 3,
    checks: 'passing',
  });
  // Unknown check states are dropped rather than guessed.
  assert.equal(prFromInputs({ linesChanged: 10, checks: 'green-ish' }).checks, undefined);
});

test('actions reject a missing/invalid issue key without calling Jira', async () => {
  for (const handler of [triagePr, listBlockers]) {
    const result = await handler({});
    assert.match(result.error, /issueKey/);
    const bad = await handler({ issueKey: 'not a key' });
    assert.match(bad.error, /issueKey/);
  }
});

test('demo seed plan shows distinct verdict stories and is label-idempotent', () => {
  assert.equal(DEMO_LABEL, 'pr-triage-demo');
  assert.deepEqual(
    DEMO_PLAN.map((p) => p.role),
    ['blocker', 'blocked', 'ready', 'stale']
  );
  const summaries = DEMO_PLAN.map((p) => p.summary);
  assert.equal(new Set(summaries).size, summaries.length);
  const blocked = DEMO_PLAN.find((p) => p.role === 'blocked');
  assert.equal(blocked.priority, 'Highest');
  assert.ok(blocked.subtasks.length >= 2);
  const stale = DEMO_PLAN.find((p) => p.role === 'stale');
  assert.ok(stale.dueInDays < 0 && !stale.assignToMe);
});
