import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isNeedsAuthentication,
  rethrowIfNeedsAuthentication,
} from '../src/lib/auth-error.js';

test('recognises the Forge consent signal by name', () => {
  const err = new Error('Authentication Required');
  err.name = 'NEEDS_AUTHENTICATION_ERR';
  assert.equal(isNeedsAuthentication(err), true);
  assert.throws(() => rethrowIfNeedsAuthentication(err), err);
});

test('recognises the consent signal by message fallback', () => {
  assert.equal(
    isNeedsAuthentication(new Error('Authentication Required')),
    true
  );
});

test('ordinary errors are not swallowed or rethrown', () => {
  const err = new Error('Jira returned 400 creating project PRT.');
  assert.equal(isNeedsAuthentication(err), false);
  assert.equal(rethrowIfNeedsAuthentication(err), undefined);
  assert.equal(isNeedsAuthentication(null), false);
});
