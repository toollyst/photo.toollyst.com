import type { MenuItemWithKey } from '@photo/platform';

// The menu bar's keys as the person bound them in the editor's keymap
// (`shift+mod+o`), written as Electron accelerators (`Shift+CommandOrControl+O`).

const KEYS: Readonly<Record<string, string>> = {
  space: 'Space',
  backspace: 'Backspace',
  delete: 'Delete',
  enter: 'Enter',
  escape: 'Escape',
  tab: 'Tab',
  arrowleft: 'Left',
  arrowright: 'Right',
  arrowup: 'Up',
  arrowdown: 'Down',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  '=': '=',
};

/** A binding as an accelerator; undefined when it is none or not one Electron knows. */
export function menuAccelerator(
  binding: string | null | undefined,
): string | undefined {
  if (!binding) return undefined;
  const parts = binding.endsWith('+')
    ? [...binding.slice(0, -1).split('+').filter(Boolean), '+']
    : binding.split('+');
  const key = parts.pop();
  if (!key) return undefined;
  const words: string[] = [];
  for (const part of parts) {
    if (part === 'alt') words.push('Alt');
    else if (part === 'shift') words.push('Shift');
    else if (part === 'mod') words.push('CommandOrControl');
    else return undefined;
  }
  const name =
    KEYS[key] ??
    (/^f([1-9]|1\d|2[0-4])$/.test(key)
      ? key.toUpperCase()
      : /^[\x21-\x7e]$/.test(key)
        ? key.toUpperCase()
        : undefined);
  if (!name) return undefined;
  return [...words, name].join('+');
}

const ITEMS: readonly MenuItemWithKey[] = [
  'open-photos',
  'new-canvas',
  'settings',
  'select-all',
  'back',
  'forward',
];

/**
 * The menu's keys from what the window sent, every item's accelerator or
 * undefined (no key); an item it left out keeps `before`'s.
 */
export function menuAccelerators(
  sent: unknown,
  before: Partial<Record<MenuItemWithKey, string | undefined>>,
): Partial<Record<MenuItemWithKey, string | undefined>> {
  const next = { ...before };
  if (!sent || typeof sent !== 'object') return next;
  for (const item of ITEMS) {
    if (!(item in sent)) continue;
    const value = (sent as Record<string, unknown>)[item];
    next[item] = typeof value === 'string' ? menuAccelerator(value) : undefined;
  }
  return next;
}

/**
 * A menu item's key that a text field has too (⌘← goes to the line's
 * start): the menu shows it but doesn't take it, and the window acts on it
 * outside text fields, as on its other keys. A Mac's menu takes every key
 * it shows, so there the item shows none (Settings › Keys still does).
 */
export function windowKey(
  accelerator: string | undefined,
  platform: string,
): { accelerator?: string; registerAccelerator?: false } {
  if (!accelerator || platform === 'darwin') return {};
  return { accelerator, registerAccelerator: false };
}
