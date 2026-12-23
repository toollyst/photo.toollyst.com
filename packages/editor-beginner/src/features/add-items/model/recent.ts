import { settings } from '@photo/editor/platform';

/** What was added last, by its id: this device's, the newest first. */
const KEY = 'toollyst:add-recent';
const KEPT = 8;

/** The ids kept; none when the storage is blocked or holds something else. */
export function recentIds(): string[] {
  try {
    const kept = JSON.parse(settings().get(KEY) ?? '[]') as unknown;
    if (!Array.isArray(kept)) return [];
    return [...new Set(kept)].filter((id) => typeof id === 'string');
  } catch {
    return [];
  }
}

/** Notes what was just added. Adding works without a storage. */
export function noteRecent(id: string) {
  const ids = [id, ...recentIds().filter((each) => each !== id)];
  try {
    settings().set(KEY, JSON.stringify(ids.slice(0, KEPT)));
  } catch {
    // Blocked: there is no Recent tab.
  }
}
