// Issue-panel resolver: score the issue the panel is attached to through
// the shared path (src/lib/jira-issue.js), so the panel, Rovo and MCP all
// quote the identical score and evidence id for identical evidence.
import Resolver from '@forge/resolver';
import { prFromInputs, triageByKey } from '../lib/jira-issue.js';

const resolver = new Resolver();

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
    const pr = prFromInputs((req.payload && req.payload.pr) || {});
    const { triage } = await triageByKey(issueKey, pr);
    return { triage };
  } catch (err) {
    return { error: err && err.message ? err.message : 'Triage failed for an unknown reason.' };
  }
});

export const handler = resolver.getDefinitions();
