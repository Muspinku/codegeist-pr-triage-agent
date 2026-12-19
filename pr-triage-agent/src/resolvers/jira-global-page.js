// Global-page resolver: the one-click demo seed. Everything else on the
// global page is static explanation; this is the only write in the app,
// and it only ever creates the labelled demo project/issues the user
// explicitly asked for by clicking the button.
// NOTE: use the named makeResolver export — the default import of
// @forge/resolver arrives as a namespace object through Forge's webpack
// bundling and `new Resolver()` throws "not a constructor" at runtime
// (proven in production logs 19 Dec 2026).
import { makeResolver } from '@forge/resolver';
import { seedDemo } from '../lib/seed-demo.js';
import { rethrowIfNeedsAuthentication } from '../lib/auth-error.js';

export const handler = makeResolver({
  seedDemo: async (req) => {
    try {
      return { seed: await seedDemo(req && req.context && req.context.accountId) };
    } catch (err) {
      // Never swallow the consent signal: re-throwing it is what makes
      // Forge show "Allow access" so the user can grant the seed's
      // write/project scopes, after which the app re-initialises.
      rethrowIfNeedsAuthentication(err);
      return {
        error:
          err && err.message
            ? err.message
            : 'Demo seed failed for an unknown reason. You can still open any issue and use the PR Triage panel.',
      };
    }
  },
});
