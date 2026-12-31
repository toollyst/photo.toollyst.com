import type { MenuItemWithKey } from '@photo/platform';
import { create } from 'zustand';

import { msg } from '../../i18n';
import { panels, whenPanelsChange } from '../../panels';
import { appMenu, settings } from '../../platform';
import { toolKeys } from '../../tools/model/registry';
import {
  type Bound,
  commandFor,
  formatBinding,
  holderOf,
  type KeyPress,
  normalizeBinding,
  parseBinding,
  releases,
} from '../lib/binding';
import { AREA_KEYS } from './area-keys';
import { PHOTO_KEYS } from './photo-keys';
import type { KeyGroup, KeyPlace, KeyRow } from './types';

// The keymap: every key the studio answers, from one place. The rows come
// from the panels' definitions (`keys`) and the photo's own; the person's
// own bindings are kept on the device (`settings()`), and every handler asks
// here whether a press is its command. Settings › Keys shows and changes it.

type KeymapState = {
  /** The person's bindings, by command id, where they differ from the defaults. */
  changed: Readonly<Record<string, readonly string[]>>;
  /** Shown with ⌘⌥⇧ (a Mac, an iPad) or Ctrl, Alt, Shift. */
  apple: boolean;
};

/** ⌘ until the device says otherwise: the static page is drawn so. */
export const useKeymap = create<KeymapState>()(() => ({
  changed: {},
  apple: true,
}));

const SETTING = 'toollyst:keymap';

/**
 * Every key the studio answers, by kind: the tools' first, the panels', the
 * photo's own (opening, Undo, and Settings where the app's menu has it).
 * Two panels' keys of one kind show as one group.
 */
export function keyGroups(): KeyGroup[] {
  const photo: KeyGroup = {
    name: msg('Photo'),
    keys: [
      PHOTO_KEYS.open,
      PHOTO_KEYS.newCanvas,
      PHOTO_KEYS.undo,
      PHOTO_KEYS.redo,
      ...(appMenu()
        ? [PHOTO_KEYS.settings, PHOTO_KEYS.back, PHOTO_KEYS.forward]
        : []),
    ],
  };
  const groups: { name: string; keys: KeyRow[] }[] = [];
  const seen = new Set<string>();
  const own = toolKeys();
  for (const group of [
    ...(own.length ? [{ name: msg('Tools'), keys: own }] : []),
    ...panels().flatMap((panel) => panel.keys ?? []),
    photo,
  ]) {
    const rows = group.keys.filter((row) => {
      if (row.id === undefined) return true;
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
    const same = groups.find((each) => each.name === group.name);
    if (same) same.keys.push(...rows);
    else groups.push({ name: group.name, keys: rows });
  }
  return groups;
}

/** Every row, fixed ones too, with the bindings they have now. */
export function keyRows(): KeyRow[] {
  return keyGroups().flatMap((group) =>
    group.keys.map((row) => ({ ...row, keys: bindingsOf(row) })),
  );
}

/** A command's default bindings; none when no panel lists it. */
function defaultsOf(id: string): readonly string[] {
  for (const group of keyGroups()) {
    const row = group.keys.find((each) => each.id === id);
    if (row) return row.keys;
  }
  return [];
}

/** A row's bindings now: the person's, or its defaults. */
export function bindingsOf(row: KeyRow): readonly string[] {
  if (row.id === undefined) return row.keys;
  return useKeymap.getState().changed[row.id] ?? row.keys;
}

/** The commands of a place with their bindings now, as a press is resolved. */
const bound = (place?: KeyPlace): Bound[] =>
  keyRows().flatMap((row) =>
    row.id === undefined || row.place !== place
      ? []
      : [{ id: row.id, keys: row.keys }],
  );

/**
 * The command a key press asks for, among every key the studio answers;
 * null when none. A handler acts when it is one of its own:
 * `keyCommand(event) === PHOTO_KEYS.undo.id`. `place`: only the keys of
 * that place.
 */
export const keyCommand = (press: KeyPress, place?: KeyPlace): string | null =>
  press.command ?? commandFor(bound(place), press);

/**
 * Does what a command's key does, whether it has one or not: the same
 * handler answers it, as if it were pressed over the photo, or in `at`.
 * Whether one did.
 */
export function pressCommand(id: string, at: Element = document.body): boolean {
  const event = Object.assign(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true }),
    { command: id },
  );
  at.dispatchEvent(event);
  return event.defaultPrevented;
}

/** Whether a key coming up lets go of a held command (Space for the hand). */
export function keyReleases(press: KeyPress, id: string): boolean {
  const keys = useKeymap.getState().changed[id] ?? defaultsOf(id);
  return keys.some((key) => releases(key, press));
}

/** A binding as this device shows it (`⇧⌘G`, `Ctrl+Shift+G`). */
export const formatKey = (binding: string): string =>
  formatBinding(binding, useKeymap.getState().apple);

function labelOf(
  { changed, apple }: KeymapState,
  id: string,
): string | undefined {
  const first = (changed[id] ?? defaultsOf(id))[0];
  return first === undefined ? undefined : formatBinding(first, apple);
}

/** A command's first binding as shown, for a tooltip or a menu; undefined when it has none. */
export const keyLabel = (id: string): string | undefined =>
  labelOf(useKeymap.getState(), id);

/**
 * `keyLabel` while rendering: the label follows the person's bindings.
 * `const keyOf = useKeyLabels(); keyOf(LAYER_KEYS.up.id)`.
 */
export function useKeyLabels(): (id: string) => string | undefined {
  const changed = useKeymap((s) => s.changed);
  const apple = useKeymap((s) => s.apple);
  return (id) => labelOf({ changed, apple }, id);
}

/**
 * The row that has `binding` now, other than `except`, where that one
 * answers; null when it is free there.
 */
export function keyHolder(binding: string, except?: string): KeyRow | null {
  const rows = keyRows();
  const place = rows.find((row) => except && row.id === except)?.place;
  return holderOf(
    rows.filter((row) => row.place === place),
    binding,
    except,
  );
}

function keep(changed: Readonly<Record<string, readonly string[]>>) {
  useKeymap.setState({ changed });
  try {
    if (Object.keys(changed).length) {
      settings().set(SETTING, JSON.stringify(changed));
    } else {
      settings().remove(SETTING);
    }
  } catch {
    // The device refuses to remember: the bindings last until the page goes.
  }
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((key, index) => key === b[index]);

/** Binds a command to `keys` (none: no key), in place of what it had. */
export function setBinding(id: string, keys: readonly string[]) {
  const lines = keys.flatMap((key) => normalizeBinding(key) ?? []);
  const { [id]: _, ...rest } = useKeymap.getState().changed;
  keep(same(lines, defaultsOf(id)) ? rest : { ...rest, [id]: lines });
}

/** Binds a command to `binding`, taking it from the command that had it. */
export function takeBinding(id: string, binding: string) {
  const line = normalizeBinding(binding);
  if (!line) return;
  const holder = keyHolder(line, id);
  if (holder?.id) {
    setBinding(
      holder.id,
      bindingsOf(holder).filter((key) => normalizeBinding(key) !== line),
    );
  }
  setBinding(id, [line]);
}

/** A command back to its default bindings. */
export function resetBinding(id: string) {
  const { [id]: _, ...rest } = useKeymap.getState().changed;
  keep(rest);
}

/** Every command back to its default bindings. */
export const resetAllBindings = () => keep({});

/** Whether the person changed a command's bindings. */
export const bindingChanged = (id: string): boolean =>
  id in useKeymap.getState().changed;

/** The person's kept bindings; what is not a binding is dropped. */
function readKept(): Record<string, readonly string[]> {
  try {
    const text = settings().get(SETTING);
    if (!text) return {};
    const kept: unknown = JSON.parse(text);
    if (!kept || typeof kept !== 'object' || Array.isArray(kept)) return {};
    const changed: Record<string, readonly string[]> = {};
    for (const [id, keys] of Object.entries(kept)) {
      if (!Array.isArray(keys)) continue;
      changed[id] = keys.flatMap((key) =>
        typeof key === 'string' && parseBinding(key)
          ? [normalizeBinding(key) as string]
          : [],
      );
    }
    return changed;
  } catch {
    // Storage refused, or not ours: the defaults.
    return {};
  }
}

/** A Mac, an iPhone or an iPad: keys are shown with ⌘. */
function isApple(): boolean {
  const platform =
    typeof navigator === 'undefined' ? '' : (navigator.platform ?? '');
  return !platform || /Mac|iPhone|iPad|iPod/.test(platform);
}

/** The app menu's items that have a key, and the command each one is. */
const MENU: Record<MenuItemWithKey, string> = {
  'open-photos': PHOTO_KEYS.open.id,
  'new-canvas': PHOTO_KEYS.newCanvas.id,
  settings: PHOTO_KEYS.settings.id,
  'select-all': AREA_KEYS['select-all'].id,
  back: PHOTO_KEYS.back.id,
  forward: PHOTO_KEYS.forward.id,
};

/**
 * The app menu's keys, from the keymap: each item's first binding with ⌘ or
 * ⌥ (a menu's key without one would take the letter from a text field).
 */
function showMenuKeys() {
  const menu = appMenu();
  if (!menu?.showKeys) return;
  const keys: Partial<Record<MenuItemWithKey, string | null>> = {};
  for (const [item, id] of Object.entries(MENU) as [
    MenuItemWithKey,
    string,
  ][]) {
    const all = useKeymap.getState().changed[id] ?? defaultsOf(id);
    keys[item] =
      all.find((key) => {
        const chord = parseBinding(key);
        return !!chord && (chord.mod || chord.alt);
      }) ?? null;
  }
  menu.showKeys(keys);
}

/**
 * Reads the person's bindings and how this device writes keys, after the
 * first paint (the static page shows the defaults), and keeps the app
 * menu's keys in step. Returns the stop.
 */
export function startKeymap(): () => void {
  useKeymap.setState({ changed: readKept(), apple: isApple() });
  showMenuKeys();
  const stops = [
    useKeymap.subscribe((now, before) => {
      if (now.changed !== before.changed) showMenuKeys();
    }),
    // A panel's keys come with its code.
    whenPanelsChange(showMenuKeys),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
