import { FORMAT_OPTIONS } from '@photo/engine';

/** "JPEG", "WebP", or "Original format" for `keep`. */
export const formatLabel = (format: unknown) =>
  format === 'keep'
    ? 'Original format'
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
 * Changed settings as one short line: as many as fit, then "· 3 more", or
 * "5 changes" when not even one fits with the rest counted.
 */
export function listChanges(changes: readonly string[]): string {
  if (!changes.length) return 'No change';
  const all = changes.join(' · ');
  if (all.length <= SUMMARY_LENGTH) return all;
  for (let shown = changes.length - 1; shown > 0; shown--) {
    const line = `${changes.slice(0, shown).join(' · ')} · ${changes.length - shown} more`;
    if (line.length <= SUMMARY_LENGTH) return line;
  }
  return `${changes.length} changes`;
}

/** A slider change, e.g. `shadows +40`. */
export const signed = (label: string, value: unknown) =>
  `${label} ${Number(value) > 0 ? '+' : ''}${value}`;

/**
 * A name a person chose, when it fits in a summary with `room` characters to
 * spare; otherwise `fallback`. The full name is in Settings.
 */
export const fitName = (name: string, fallback: string, room = 0) =>
  name && name.length <= SUMMARY_LENGTH - room ? name : fallback;
