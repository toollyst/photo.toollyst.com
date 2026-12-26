import { join } from 'node:path';
import type { FullConfig } from '@playwright/test';

/** Another checkout's server on this port is another build's pages: say so, not test them. */
export default async function serves({ rootDir }: FullConfig) {
  if (process.env.E2E_ANY_SERVER) return;
  const port = Number(process.env.E2E_PORT ?? 4173);
  const ours = join(rootDir, '..', 'out');
  const theirs = await fetch(`http://localhost:${port}/.serves`).then(
    (reply) => (reply.ok ? reply.text() : 'a folder it does not tell'),
  );
  if (theirs === ours) return;
  throw new Error(
    `Port ${port} serves ${theirs}, not ${ours}. Take another with E2E_PORT, stop that server, or set E2E_ANY_SERVER=1 when it is the one to test.`,
  );
}
