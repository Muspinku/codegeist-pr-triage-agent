// Shared Jira reads for every triage surface.
//
// The issue panel resolver, the four Rovo actions and the MCP tools all
// fetch the issue through this one module and score it with the one
// deterministic engine (src/engine/triage.js). That is what makes the
// product promise true: identical evidence produces the identical score,
// verdict and evidence id in the panel, in Rovo chat and over MCP — a
// judge can re-run triage on any surface and verify the number instead
// of trusting prose.
//
// Auth: api.asUser() everywhere, so every surface only ever sees issues
// the invoking user can see. No GitHub token is involved at any point.
import api, { route } from '@forge/api';
import { triageIssue } from '../engine/triage.js';

// Every field the engine reads. Keep this list in one place: if a surface
// fetched fewer fields, its score could drift from the panel's.
export const ISSUE_FIELDS =
  'summary,status,assignee,reporter,priority,issuelinks,subtasks,labels,components,issuetype,created,updated,duedate';

// Action inputs arrive either directly on the event or wrapped in a
// payload property, depending on how the platform delivers them.
export function actionInputs(event) {
  if (!event || typeof event !== 'object') return {};
  return event.payload && typeof event.payload === 'object'
    ? { ...event, ...event.payload }
    : event;
}

export function normaliseIssueKey(raw) {
  return String(raw || '').trim().toUpperCase();
}

// Optional PR evidence from action inputs. Returns null when the user gave
// no PR size at all, so the engine scores the evidence as missing instead
// of inventing a pull request.
export function prFromInputs(inputs) {
  const lines = Number(inputs.linesChanged);
  const files = Number(inputs.filesChanged);
  const hasLines = inputs.linesChanged != null && inputs.linesChanged !== '' && Number.isFinite(lines);
  const hasFiles = inputs.filesChanged != null && inputs.filesChanged !== '' && Number.isFinite(files);
  if (!hasLines && !hasFiles) return null;
  const checks = ['passing', 'failing', 'pending'].includes(
    String(inputs.checks || '').trim().toLowerCase()
  )
    ? String(inputs.checks).trim().toLowerCase()
    : undefined;
  return {
    linesChanged: hasLines ? Math.max(0, Math.round(lines)) : 0,
    filesChanged: hasFiles ? Math.max(0, Math.round(files)) : 0,
    checks,
  };
}

export async function fetchIssue(issueKey) {
  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`,
    { headers: { Accept: 'application/json' } }
  );
  if (response.status === 404) {
    throw new Error(`Issue ${issueKey} was not found, or you cannot see it.`);
  }
  if (!response.ok) {
    throw new Error(`Jira returned ${response.status} while reading ${issueKey}.`);
  }
  return response.json();
}

// A pull request already linked to the issue (remote link) counts as
// evidence that a PR exists; its size stays unverified until the user
// enters it. Failure here must never break triage, so it degrades to
// "no linked PR found".
export async function findLinkedPr(issueKey) {
  try {
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}/remotelink`,
      { headers: { Accept: 'application/json' } }
    );
    if (!response.ok) return null;
    const links = await response.json();
    const pr = (Array.isArray(links) ? links : []).find((link) => {
      const url = (link.object && link.object.url) || '';
      const title = (link.object && link.object.title) || '';
      return /\/pull\/|\/pull-requests\//.test(url) || /pull request/i.test(title);
    });
    return pr ? { url: pr.object.url } : null;
  } catch (err) {
    return null;
  }
}

// The one scoring path. Explicit PR size wins; otherwise a linked PR is
// used as (unverified-size) evidence; otherwise the engine scores the
// missing evidence honestly.
export async function triageByKey(issueKey, pr) {
  const issue = await fetchIssue(issueKey);
  const evidence = pr || (await findLinkedPr(issueKey));
  return { issue, triage: triageIssue(issue, { pr: evidence }) };
}
