// PR Triage issue panel — the deterministic surface a judge can test
// without Rovo, credits or a GitHub token. Shows the verdict, the full
// risk breakdown behind it, who should review and why, the issue context
// the score came from, and lets the user enter PR size to re-score.
import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge, Button, Heading, Inline, Lozenge, ProgressBar,
  SectionMessage, Spinner, Stack, Strong, Text, Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const VERDICT_APPEARANCE = {
  'Ready to review': 'success',
  'Review with care': 'inprogress',
  'Needs work before review': 'moved',
  'Blocked — high risk': 'removed',
};

const App = () => {
  const [state, setState] = useState({ loading: true, error: null, triage: null });
  const [lines, setLines] = useState('');
  const [files, setFiles] = useState('');

  const load = useCallback(async (pr) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const result = await invoke('getTriage', pr ? { pr } : {});
      if (result && result.error) {
        setState({ loading: false, error: result.error, triage: null });
      } else {
        setState({ loading: false, error: null, triage: result.triage });
      }
    } catch (err) {
      setState({ loading: false, error: 'Could not reach the triage resolver. Try Refresh.', triage: null });
    }
  }, []);

  useEffect(() => { load(null); }, [load]);

  if (state.loading && !state.triage) {
    return (
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text>Scoring this issue for review risk…</Text>
        </Inline>
      </Stack>
    );
  }

  if (state.error) {
    return (
      <Stack space="space.150">
        <SectionMessage appearance="error" title="Triage unavailable">
          <Text>{state.error}</Text>
        </SectionMessage>
        <Button appearance="primary" onClick={() => load(null)}>Try again</Button>
      </Stack>
    );
  }

  const t = state.triage;
  const c = t.context;

  const rescore = () => {
    const linesChanged = parseInt(lines, 10);
    const filesChanged = parseInt(files, 10);
    if (Number.isNaN(linesChanged) && Number.isNaN(filesChanged)) return;
    load({
      linesChanged: Number.isNaN(linesChanged) ? 0 : linesChanged,
      filesChanged: Number.isNaN(filesChanged) ? 0 : filesChanged,
    });
  };

  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Heading size="medium">{t.verdict}</Heading>
        <Badge appearance={t.score >= 55 ? 'removed' : t.score >= 30 ? 'inprogress' : 'added'}>
          {`Risk ${t.score}/100`}
        </Badge>
      </Inline>
      <ProgressBar value={t.score / 100} />
      <Text>
        {`${c.key} · ${c.issueType} · ${c.status} · ${c.priority} priority · evidence ${t.evidenceId} (same evidence, same score — in this panel, in Rovo, everywhere).`}
      </Text>

      <Heading size="small">Why this score</Heading>
      <Stack space="space.100">
        {t.breakdown.map((f) => (
          <Stack key={f.key} space="space.050">
            <Inline space="space.100" alignBlock="center">
              <Strong>{f.label}</Strong>
              <Lozenge appearance={f.severity === 'high' ? 'removed' : f.severity === 'medium' ? 'moved' : 'success'}>
                {`${f.points}/${f.max}`}
              </Lozenge>
            </Inline>
            <Text>{f.detail}</Text>
          </Stack>
        ))}
      </Stack>

      <Heading size="small">Who should review</Heading>
      <Text>
        <Strong>{t.reviewer.name}</Strong>
        {` — ${t.reviewer.reason}`}
      </Text>

      {t.blockers.length > 0 && (
        <SectionMessage appearance="warning" title="Blocked">
          <Text>{t.blockers.map((b) => `${b.key} (${b.status})`).join(', ')}</Text>
        </SectionMessage>
      )}

      <Heading size="small">Next actions</Heading>
      <Stack space="space.050">
        {t.nextActions.map((action, i) => (
          <Text key={i}>{`${i + 1}. ${action}`}</Text>
        ))}
      </Stack>

      <Heading size="small">Issue context</Heading>
      <Text>{c.summary || '(no summary)'}</Text>
      <Text>
        {`Assignee ${c.assignee} · Reporter ${c.reporter} · Subtasks ${c.subtasksDone}/${c.subtasksTotal} done`
          + (c.components.length ? ` · Components ${c.components.join(', ')}` : '')
          + (c.labels.length ? ` · Labels ${c.labels.join(', ')}` : '')
          + (c.duedate ? ` · Due ${c.duedate}${c.overdue ? ' (overdue)' : ''}` : '')}
      </Text>
      {c.links.length > 0 && (
        <Text>{`Linked: ${c.links.map((l) => `${l.key} ${l.relation} (${l.status})`).join('; ')}`}</Text>
      )}

      <Heading size="small">Score a pull request</Heading>
      <Text>No GitHub token needed — enter the PR size and re-score instantly.</Text>
      <Inline space="space.100" alignBlock="end">
        <Textfield label="Lines changed" value={lines} onChange={(e) => setLines(e.target.value)} />
        <Textfield label="Files changed" value={files} onChange={(e) => setFiles(e.target.value)} />
        <Button appearance="primary" onClick={rescore} isLoading={state.loading}>Re-score</Button>
        <Button onClick={() => load(null)}>Refresh</Button>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
