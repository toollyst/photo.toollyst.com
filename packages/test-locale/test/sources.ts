import { createRequire } from 'node:module';
import { dirname } from 'node:path';

const require = createRequire(import.meta.url);

/**
 * The `src` folder of a package this one declares, found through the
 * package itself (its entry, src/index.ts), never by a path out of here.
 */
export const srcOf = (name: string) =>
  dirname(require.resolve(`@photo/${name}`));
