import { FORMAT_OPTIONS, type Translate } from '@photo/engine';

/** "JPEG", "WebP", or "Original format" for `keep`. */
export const formatLabel = (format: unknown, t: Translate) =>
  format === 'keep'
    ? t('Original format')
    : (FORMAT_OPTIONS.find((option) => option.value === format)?.label ??
      String(format));

/** Today as a digicam date stamp, e.g. `'26 9 29`. */
export function todayStamp(): string {
  const now = new Date();
  const year = String(now.getFullYear()).slice(2);
  return `'${year} ${now.getMonth() + 1} ${now.getDate()}`;
}

/** How many characters a step summary fits in the narrowest Steps window. */
const SUMMARY_LENGTH = 25;

/**
 * Korean, Chinese and Japanese glyphs, which take the room of two Latin
 * letters. A glyph outside the basic plane counted as two before, and still
 * does.
 */
const isWide = (code: number) =>
  (code >= 0x1100 && code <= 0x115f) ||
  (code >= 0x2e80 && code <= 0xa4cf) ||
  (code >= 0xac00 && code <= 0xd7a3) ||
  (code >= 0xf900 && code <= 0xfaff) ||
  (code >= 0xff00 && code <= 0xff60) ||
  code > 0xffff;

/** How wide a text is, counted in Latin letters: English is its length. */
function textWidth(text: string): number {
  let width = 0;
  for (const glyph of text) width += isWide(glyph.codePointAt(0) ?? 0) ? 2 : 1;
  return width;
}

/**
 * Changed settings as one short line: as many as fit, then "· 3 more", or
 * "5 changes" when not even one fits with the rest counted.
 */
export function listChanges(changes: readonly string[], t: Translate): string {
  if (!changes.length) return t('No change');
  const all = changes.join(' · ');
  if (textWidth(all) <= SUMMARY_LENGTH) return all;
  for (let shown = changes.length - 1; shown > 0; shown--) {
    const line = `${changes.slice(0, shown).join(' · ')} · ${t('{count} more', { count: changes.length - shown })}`;
    if (textWidth(line) <= SUMMARY_LENGTH) return line;
  }
  return t('{count} changes', { count: changes.length });
}

/** How many characters a number's box beside its slider holds. */
const NUMBER_LENGTH = 6;

/**
 * A number to read, as closely as its box holds it: a crop leaves lengths
 * and places many digits (`266.666667`), which only the value itself keeps.
 */
export function shownNumber(value: number): number {
  if (String(value).length <= NUMBER_LENGTH) return value;
  const whole =
    String(Math.trunc(value)).length + (value < 0 && value > -1 ? 1 : 0);
  return Number(value.toFixed(Math.max(0, NUMBER_LENGTH - 1 - whole)));
}

/** A slider change, e.g. `shadows +40`. The label is already translated. */
export const signed = (label: string, value: unknown) =>
  `${label} ${Number(value) > 0 ? '+' : ''}${shownNumber(Number(value))}`;

/**
 * A name a person chose, when it fits in a summary with `room` characters to
 * spare; otherwise `fallback`. The full name is in Settings.
 */
export const fitName = (name: string, fallback: string, room = 0) =>
  name && textWidth(name) <= SUMMARY_LENGTH - room ? name : fallback;
