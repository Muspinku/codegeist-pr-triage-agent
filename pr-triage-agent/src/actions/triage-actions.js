// The four narrow Rovo actions — also exposed unchanged as MCP tools.
//
// Each action does exactly one job and answers from the same deterministic
// engine the Jira panel uses (src/engine/triage.js via src/lib/jira-issue.js),
// so Rovo chat, MCP clients and the panel quote identical scores and
// evidence ids for identical evidence. All four are read-only (GET) and run
// as the invoking user; none of them invents a person, a PR or a link.
import { analyseLinks } from '../engine/triage.js';
import {
  actionInputs,
  normaliseIssueKey,
  prFromInputs,
  triageByKey,
} from '../lib/jira-issue.js';
import { rethrowIfNeedsAuthentication } from '../lib/auth-error.js';

// Shared guard: every action needs a plausible issue key, and every failure
// comes back as a plain { error } the agent can relay instead of a stack.
async function withIssue(event, run) {
  const inputs = actionInputs(event);
  const issueKey = normaliseIssueKey(inputs.issueKey);
  if (!/^[A-Z][A-Z0-9]*-\d+$/.test(issueKey)) {
    return {
      error:
        'Missing or invalid issueKey. Give a Jira issue key like PROJ-123.',
    };
  }
  try {
    return await run(issueKey, inputs);
  } catch (err) {
    rethrowIfNeedsAuthentication(err);
    return {
      error: err && err.message ? err.message : `Could not triage ${issueKey}.`,
    };
  }
}

// triage-pr: the full verdict for one issue/PR pair.
export async function triagePr(event) {
  return withIssue(event, async (issueKey, inputs) => {
    const { triage } = await triageByKey(issueKey, prFromInputs(inputs));
    return {
      headline: `${issueKey}: ${triage.verdict} — risk ${triage.score}/100 (evidence ${triage.evidenceId}).`,
      ...triage,
    };
  });
}

// find-reviewer: who should review, and the honest reason why them.
export async function findReviewer(event) {
  return withIssue(event, async (issueKey, inputs) => {
    const { triage } = await triageByKey(issueKey, prFromInputs(inputs));
    return {
      issueKey,
      reviewer: triage.reviewer,
      verdict: triage.verdict,
      score: triage.score,
      evidenceId: triage.evidenceId,
      assignee: triage.context.assignee,
      reporter: triage.context.reporter,
      components: triage.context.components,
      note: 'Reviewer routing never invents a person: component lead first, then reporter, then assignee self-check.',
    };
  });
}

// summarise-linked-issue: the issue plus everything linked to it, so the
// agent can explain the neighbourhood before anyone merges into it.
export async function summariseLinkedIssue(event) {
  return withIssue(event, async (issueKey, inputs) => {
    const { issue, triage } = await triageByKey(issueKey, prFromInputs(inputs));
    const { links, blockers, openLinked } = analyseLinks(
      (issue.fields && issue.fields.issuelinks) || []
    );
    return {
      issueKey,
      context: triage.context,
      links,
      openLinkedCount: openLinked.length,
      blockerCount: blockers.length,
      verdict: triage.verdict,
      score: triage.score,
      evidenceId: triage.evidenceId,
    };
  });
}

// list-blockers: only what stops this work landing, nothing else.
export async function listBlockers(event) {
  return withIssue(event, async (issueKey, inputs) => {
    const { triage } = await triageByKey(issueKey, prFromInputs(inputs));
    return {
      issueKey,
      blocked: triage.blockers.length > 0,
      blockers: triage.blockers,
      verdict: triage.verdict,
      score: triage.score,
      evidenceId: triage.evidenceId,
      nextActions: triage.nextActions,
      note:
        triage.blockers.length === 0
          ? 'No open issue is blocking this work.'
          : 'An open blocker caps the verdict at "Needs work before review" until it closes or the PR is split.',
    };
  });
}
