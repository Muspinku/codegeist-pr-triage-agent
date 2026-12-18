// Global-page resolver: the one-click demo seed. Everything else on the
// global page is static explanation; this is the only write in the app,
// and it only ever creates the labelled demo project/issues the user
// explicitly asked for by clicking the button.
import Resolver from '@forge/resolver';
import { seedDemo } from '../lib/seed-demo.js';

const resolver = new Resolver();

resolver.define('seedDemo', async () => {
  try {
    return { seed: await seedDemo() };
  } catch (err) {
    return {
      error:
        err && err.message
          ? err.message
          : 'Demo seed failed for an unknown reason. You can still open any issue and use the PR Triage panel.',
    };
  }
});

export const handler = resolver.getDefinitions();
