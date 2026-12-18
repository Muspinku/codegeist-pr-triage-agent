// PR Triage issue panel — the deterministic surface a judge can test
// without Rovo, credits or a GitHub token. Shows the verdict, the full
// risk breakdown behind it, who should review and why, the issue context
// the score came from, and lets the user enter PR size to re-score.
import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, EmptyState, Heading, Inline, Label, Lozenge, ProgressBar,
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
  const [checks, setChecks] = useState('');
  const [inputError, setInputError] = useState(null);

  const load = useCallback(async (pr) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const result = await invoke('getTriage', pr ? { pr } : {});
      if (result && result.error) {
        setState((prev) => ({ loading: false, error: result.error, triage: prev.triage }));
      } else {
        setState({ loading: false, error: null, triage: result.triage });
      }
    } catch (err) {
      setState((prev) => ({
        loading: false,
        error: 'Could not reach the triage resolver. Try Refresh.',
        triage: prev.triage,
      }));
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

  if (state.error && !state.triage) {
    return (
      <Stack space="space.150">
        <SectionMessage appearance="error" title="Triage unavailable">
          <Text>{state.error}</Text>
        </SectionMessage>
        <Button appearance="primary" onClick={() => load(null)}>Try again</Button>
      </Stack>
    );
  }

  if (!state.triage) {
    return (
      <Stack space="space.150">
        <EmptyState
          header="No triage yet"
          description="This panel scores the issue it is attached to. Refresh to run triage."
        />
        <Button appearance="primary" onClick={() => load(null)}>Run triage</Button>
      </Stack>
    );
  }

  const t = state.triage;
  const c = t.context;

  const rescore = () => {
    const linesChanged = parseInt(lines, 10);
    const filesChanged = parseInt(files, 10);
    if (Number.isNaN(linesChanged) && Number.isNaN(filesChanged)) {
      setInputError('Enter lines changed, files changed, or both — for example 80 lines / 3 files.');
      return;
    }
    if (linesChanged < 0 || filesChanged < 0) {
      setInputError('PR size cannot be negative.');
      return;
    }
    const checkState = checks.trim().toLowerCase();
    if (checkState && !['passing', 'failing', 'pending'].includes(checkState)) {
      setInputError('Checks must be passing, failing or pending — or leave it blank.');
      return;
    }
    setInputError(null);
    load({
      linesChanged: Number.isNaN(linesChanged) ? 0 : linesChanged,
      filesChanged: Number.isNaN(filesChanged) ? 0 : filesChanged,
      checks: checkState || undefined,
    });
  };

  return (
    <Stack space="space.200">
      {state.error && (
        <SectionMessage appearance="warning" title="Showing the last successful triage">
          <Text>{state.error}</Text>
        </SectionMessage>
      )}
      <Inline space="space.100" alignBlock="center">
        <Heading size="medium">PR Triage verdict</Heading>
        <Lozenge appearance={VERDICT_APPEARANCE[t.verdict] || 'default'}>{t.verdict}</Lozenge>
        <Lozenge appearance={t.score >= 55 ? 'removed' : t.score >= 30 ? 'moved' : 'success'}>
          {`Risk ${t.score}/100`}
        </Lozenge>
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
        <Stack space="space.050">
          <Label labelFor="pr-lines">Lines changed</Label>
          <Textfield id="pr-lines" placeholder="e.g. 80" value={lines} onChange={(e) => setLines(e.target.value)} />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="pr-files">Files changed</Label>
          <Textfield id="pr-files" placeholder="e.g. 3" value={files} onChange={(e) => setFiles(e.target.value)} />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="pr-checks">Checks (optional)</Label>
          <Textfield id="pr-checks" placeholder="passing / failing / pending" value={checks} onChange={(e) => setChecks(e.target.value)} />
        </Stack>
        <Button appearance="primary" onClick={rescore} isDisabled={state.loading}>Re-score</Button>
        <Button onClick={() => load(null)} isDisabled={state.loading}>Refresh</Button>
      </Inline>
      {inputError && (
        <SectionMessage appearance="warning" title="Check the PR size">
          <Text>{inputError}</Text>
        </SectionMessage>
      )}
      {state.loading && (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text>Re-scoring with the new evidence…</Text>
        </Inline>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
