/**
 * Small values this device keeps for the person: the view they chose, starred
 * tools, saved recipes, a seen tour. Reads are synchronous, because the
 * editor applies them as it mounts. Never a secret and never a photo (photos
 * go to the file store).
 *
 * Every call may throw when the device refuses (a private window, blocked
 * storage, a full quota). Callers catch it and pick their own fallback: the
 * tour counts as seen, a view switch lasts until the page closes.
 *
 * Boot scripts that run before the first paint read the web implementation's
 * storage directly; a desktop implementation keeps the same keys there.
 */
export interface Settings {
  /** The value under `key`; null when there is none. */
  get(key: string): string | null;
  /** Keeps `value` under `key`, in place of what was there. */
  set(key: string, value: string): void;
  /** Forgets `key`; fine when there is nothing. */
  remove(key: string): void;
}
