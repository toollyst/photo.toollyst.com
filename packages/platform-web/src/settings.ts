import type { Settings } from '@photo/platform';

/**
 * Settings in this browser's localStorage, under the keys the boot scripts
 * read. Throws as localStorage does when storage is blocked or full.
 */
export function createWebSettings(): Settings {
  return {
    get: (key) => localStorage.getItem(key),
    set: (key, value) => localStorage.setItem(key, value),
    remove: (key) => localStorage.removeItem(key),
  };
}
