import { testEnv } from './test-env';

/**
 * Runs with no window on screen and no Dock icon, at full speed: a sample
 * recording session or a test reads pictures from the app, never from the
 * screen. `PHOTO_DESKTOP_HIDDEN=1`, never in the app people install.
 */
export const HIDDEN = testEnv('PHOTO_DESKTOP_HIDDEN') === '1';
