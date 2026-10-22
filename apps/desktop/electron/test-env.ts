import { app } from 'electron';

/**
 * What tests and `pnpm dev` set in the environment (a data folder, a dev
 * server, a stand-in generator…): read only where the app runs from its
 * build, never in the app people install.
 */
export const testEnv = (name: string): string | undefined =>
  app.isPackaged ? undefined : process.env[name];
