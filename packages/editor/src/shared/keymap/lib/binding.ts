// Key bindings as the keymap keeps them: one portable line per binding,
// `mod+j`, `shift+mod+g`, `alt+]`, `[`, `space`. `mod` is ⌘ or Ctrl (either
// counts, as the editor's keys always have). Pure: no DOM, no store.

/** A key press as the keymap reads it: what a KeyboardEvent carries. */
export type KeyPress = {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  /** The command it is, whatever its keys: pressed by its name (`pressCommand`). */
  command?: string;
};

/** A binding taken apart. */
export type Chord = { key: string; mod: boolean; alt: boolean; shift: boolean };

/**
 * The key under a shifted character on a US keyboard: ⇧[ types `{`, ⇧= `+`.
 * `+` is `=` with or without Shift (the number pad's has none), so ⌘+ and
 * ⌘= are one binding, as the editor has always read them.
 */
const SHIFTED: Readonly<Record<string, string>> = {
  '{': '[',
  '}': ']',
  '+': '=',
  _: '-',
  ')': '0',
  '!': '1',
  '@': '2',
  '#': '3',
  $: '4',
  '%': '5',
  '^': '6',
  '&': '7',
  '*': '8',
  '(': '9',
  ':': ';',
  '"': "'",
  '<': ',',
  '>': '.',
  '?': '/',
  '|': '\\',
  '~': '`',
};

/** The key a physical key stands for, when the character says nothing (⌥ on a Mac, an input method). */
const CODES: Readonly<Record<string, string>> = {
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  NumpadAdd: '=',
  NumpadSubtract: '-',
  Slash: '/',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Backquote: '`',
  Space: 'space',
};

/** Other names a key goes by, in bindings and in events. */
const NAMES: Readonly<Record<string, string>> = {
  ' ': 'space',
  spacebar: 'space',
  esc: 'escape',
  del: 'delete',
  return: 'enter',
  left: 'arrowleft',
  right: 'arrowright',
  up: 'arrowup',
  down: 'arrowdown',
};

/** Keys that are only ever held with another. */
const MODIFIER_KEYS = new Set([
  'shift',
  'meta',
  'control',
  'alt',
  'altgraph',
  'capslock',
  'fn',
  'fnlock',
  'hyper',
  'super',
  'os',
  'numlock',
  'scrolllock',
]);

const printable = (key: string) => /^[\x21-\x7e]$/.test(key);

/** A key's one name: `j`, `[`, `=`, `space`, `arrowleft`, `backspace`. Null for a modifier. */
export function keyName(key: string): string | null {
  if (!key) return null;
  if (key.length === 1) {
    if (key === ' ') return 'space';
    const lower = key.toLowerCase();
    return SHIFTED[lower] ?? lower;
  }
  const lower = key.toLowerCase();
  if (MODIFIER_KEYS.has(lower)) return null;
  return NAMES[lower] ?? lower;
}

/** The key of a press, by its character, or by the key itself where the character is not one (⌥] on a Mac types ‘). */
function keyOfPress(press: KeyPress): string | null {
  const { key, code } = press;
  const plain =
    key.length === 1
      ? key === ' ' || printable(key)
      : key !== 'Unidentified' && key !== 'Dead' && key !== 'Process';
  if (plain) return keyName(key);
  const letter = code && /^Key([A-Z])$/.exec(code)?.[1];
  if (letter) return letter.toLowerCase();
  const digit = code && /^Digit(\d)$/.exec(code)?.[1];
  if (digit) return digit;
  return (code && CODES[code]) || null;
}

/** A press as a chord: its key and which modifiers were down; null for a modifier alone. */
export function chordOf(press: KeyPress): Chord | null {
  const key = keyOfPress(press);
  if (!key) return null;
  return {
    key,
    mod: press.metaKey || press.ctrlKey,
    alt: press.altKey,
    shift: press.shiftKey,
  };
}

/** A chord's one line, modifiers in the Mac's order (⌥⇧⌘): `alt+shift+mod+k`. */
export function lineOf(chord: Chord): string {
  return [
    chord.alt ? 'alt' : null,
    chord.shift ? 'shift' : null,
    chord.mod ? 'mod' : null,
    chord.key,
  ]
    .filter(Boolean)
    .join('+');
}

const MOD_WORDS: Readonly<Record<string, 'mod' | 'alt' | 'shift'>> = {
  mod: 'mod',
  cmd: 'mod',
  command: 'mod',
  meta: 'mod',
  ctrl: 'mod',
  control: 'mod',
  alt: 'alt',
  option: 'alt',
  opt: 'alt',
  shift: 'shift',
};

/** A binding written by hand (`Shift+Mod+G`, `mod++`) taken apart; null when it is not one. */
export function parseBinding(text: string): Chord | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  // `+` as the key: `mod++`, or `+` alone.
  const parts = trimmed.endsWith('+')
    ? [...trimmed.slice(0, -1).split('+').filter(Boolean), '+']
    : trimmed.split('+');
  const keyPart = parts.pop();
  if (!keyPart) return null;
  const chord: Chord = { key: '', mod: false, alt: false, shift: false };
  for (const part of parts) {
    const which = MOD_WORDS[part.trim().toLowerCase()];
    if (!which || chord[which]) return null;
    chord[which] = true;
  }
  const key = keyName(keyPart.trim() || keyPart);
  if (!key) return null;
  chord.key = key;
  return chord;
}

/** A binding in its one form (`shift+mod+g`); null when it is not one. */
export function normalizeBinding(text: string): string | null {
  const chord = parseBinding(text);
  return chord ? lineOf(chord) : null;
}

/** What a press would be bound as, for recording one; null while only modifiers are down. */
export function bindingOf(press: KeyPress): string | null {
  const chord = chordOf(press);
  return chord ? lineOf(chord) : null;
}

/**
 * How well a binding takes a press: `exact` when key and modifiers are the
 * same; `loose` when the press only adds Shift to a binding without it (⇧⌘=
 * is how ⌘+ is typed, ⇧[ is the brush's bigger step); null otherwise. A
 * binding with Shift wants it.
 */
export function matchBinding(
  binding: string,
  press: KeyPress | Chord,
): 'exact' | 'loose' | null {
  const want = parseBinding(binding);
  const got = 'key' in press && 'mod' in press ? press : chordOf(press);
  if (!want || !got) return null;
  if (want.key !== got.key || want.mod !== got.mod || want.alt !== got.alt) {
    return null;
  }
  if (want.shift === got.shift) return 'exact';
  return !want.shift && got.shift ? 'loose' : null;
}

/** A command with its bindings, as the keymap resolves a press. */
export type Bound = { id: string; keys: readonly string[] };

/**
 * The command a press asks for: the one bound to exactly it, else one whose
 * binding it only adds Shift to; null when none. ⇧⌘Z is Redo, not Undo.
 */
export function commandFor(
  commands: readonly Bound[],
  press: KeyPress,
): string | null {
  const chord = chordOf(press);
  if (!chord) return null;
  let loose: string | null = null;
  for (const command of commands) {
    for (const key of command.keys) {
      const how = matchBinding(key, chord);
      if (how === 'exact') return command.id;
      if (how === 'loose' && loose === null) loose = command.id;
    }
  }
  return loose;
}

/** Whether a key coming up lets go of a held binding (Space for the hand): its key, whatever the modifiers. */
export function releases(binding: string, press: KeyPress): boolean {
  const want = parseBinding(binding);
  const got = chordOf(press);
  return !!want && !!got && want.key === got.key;
}

const APPLE_KEYS: Readonly<Record<string, string>> = {
  backspace: '⌫',
  delete: '⌦',
  enter: '↩',
  tab: '⇥',
  escape: 'Esc',
};

const KEYS: Readonly<Record<string, string>> = {
  space: 'Space',
  escape: 'Esc',
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓',
  pageup: 'Page Up',
  pagedown: 'Page Down',
  // ⌘+ and ⌘−, as menus write them.
  '=': '+',
  '-': '−',
};

/** A key as shown: `J`, `Space`, `←`, `⌫` on a Mac and `Backspace` elsewhere. */
function shownKey(key: string, apple: boolean): string {
  if (apple && APPLE_KEYS[key]) return APPLE_KEYS[key];
  if (KEYS[key]) return KEYS[key];
  if (key.length === 1) return key.toUpperCase();
  return key.charAt(0).toUpperCase() + key.slice(1);
}

/** A binding as shown: `⇧⌘G` on a Mac (and iPad), `Ctrl+Shift+G` elsewhere. */
export function formatBinding(binding: string, apple: boolean): string {
  const chord = parseBinding(binding);
  if (!chord) return binding;
  const key = shownKey(chord.key, apple);
  if (apple) {
    return `${chord.alt ? '⌥' : ''}${chord.shift ? '⇧' : ''}${chord.mod ? '⌘' : ''}${key}`;
  }
  return [
    chord.mod ? 'Ctrl' : null,
    chord.alt ? 'Alt' : null,
    chord.shift ? 'Shift' : null,
    key,
  ]
    .filter(Boolean)
    .join('+');
}

/** A row of the keymap, as conflicts are found: fixed rows (no id) keep their keys. */
export type BoundRow = { id?: string; keys: readonly string[] };

/** The row that already has `binding`, other than `except`; null when it is free. */
export function holderOf<Row extends BoundRow>(
  rows: readonly Row[],
  binding: string,
  except?: string,
): Row | null {
  const line = normalizeBinding(binding);
  if (!line) return null;
  return (
    rows.find(
      (row) =>
        (except === undefined || row.id !== except) &&
        row.keys.some((key) => normalizeBinding(key) === line),
    ) ?? null
  );
}
