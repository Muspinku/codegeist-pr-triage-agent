// Issue-panel resolver: fetch the issue the panel is attached to, then run
// the deterministic triage engine. No LLM, no GitHub token: PR evidence is
// either a remote link already on the issue, or the size the user types
// into the panel. Missing evidence is scored as missing, never invented.
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { triageIssue } from '../engine/triage.js';

const resolver = new Resolver();

const FIELDS = 'summary,status,assignee,reporter,priority,issuelinks,subtasks,labels,components,issuetype,created,updated,duedate';

async function fetchIssue(issueKey) {
  const response = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=${FIELDS}`,
    { headers: { Accept: 'application/json' } }
  );
  if (response.status === 404) throw new Error(`Issue ${issueKey} was not found, or you cannot see it.`);
  if (!response.ok) throw new Error(`Jira returned ${response.status} while reading ${issueKey}.`);
  return response.json();
}

// A PR already linked to the issue (remote link) counts as evidence that a
// PR exists; its size stays unverified until the user enters it. Failure
// here must never break triage, so it degrades to "no linked PR found".
async function findLinkedPr(issueKey) {
  try {
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}/remotelink`,
      { headers: { Accept: 'application/json' } }
    );
    if (!response.ok) return null;
    const links = await response.json();
    const pr = (Array.isArray(links) ? links : []).find((l) => {
      const url = (l.object && l.object.url) || '';
      const title = (l.object && l.object.title) || '';
      return /\/pull\/|\/pull-requests\//.test(url) || /pull request/i.test(title);
    });
    return pr ? { url: pr.object.url } : null;
  } catch (err) {
    return null;
  }
}

resolver.define('getTriage', async (req) => {
  const context = req.context || {};
  const issueKey =
    (req.payload && req.payload.issueKey) ||
    (context.extension && context.extension.issue && context.extension.issue.key) ||
    '';
  if (!issueKey) {
    return { error: 'Open this panel from a Jira issue so triage knows which issue to score.' };
  }
  try {
    const issue = await fetchIssue(issueKey);
    let pr = (req.payload && req.payload.pr) || null;
    if (!pr) pr = await findLinkedPr(issueKey);
    return { triage: triageIssue(issue, { pr }) };
  } catch (err) {
    return { error: err && err.message ? err.message : 'Triage failed for an unknown reason.' };
  }
});

export const handler = resolver.getDefinitions();
