// Forge consent signal — the one error a resolver must never swallow.
//
// When a user has not granted the app access (first use, or after the
// app's scopes changed), api.asUser() calls go out without a valid
// Authorization header, Jira answers 401, and the Forge runtime throws
// NEEDS_AUTHENTICATION_ERR ("Authentication Required"). Forge only shows
// the "Allow access" consent prompt when that error propagates out of
// the resolver call uncaught. A catch-all wrapper that returns
// { error: err.message } makes the call look successful, so the prompt
// never appears and every new user is stuck on "Authentication
// Required" forever (proven live on the demo seed, 19 Dec 2026: panel
// read worked from an earlier grant, seed write scopes had none).
//
// Rule for every resolver/action in this app: catch for friendly
// errors, but re-throw this one untouched.
export function isNeedsAuthentication(err) {
  if (!err) return false;
  if (err.name === 'NEEDS_AUTHENTICATION_ERR') return true;
  // Defensive fallback: some runtime paths surface only the message.
  return /needs_authentication|authentication required/i.test(
    String(err.message || err)
  );
}

export function rethrowIfNeedsAuthentication(err) {
  if (isNeedsAuthentication(err)) throw err;
}
