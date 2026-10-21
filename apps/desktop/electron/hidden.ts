/**
 * Runs with no window on screen and no Dock icon, at full speed: a sample
 * recording session or a test reads pictures from the app, never from the
 * screen. `PHOTO_DESKTOP_HIDDEN=1`.
 */
export const HIDDEN = process.env.PHOTO_DESKTOP_HIDDEN === '1';
