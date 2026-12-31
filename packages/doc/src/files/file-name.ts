/*
 * A file's name that every system takes. Names stay whole in the document
 * (RT-139), but a file system holds 255 bytes a name (APFS, ext4; NTFS 255
 * UTF-16 units, never more than the UTF-8 bytes), and a browser adds its
 * own while it saves (".crdownload") or when the name is taken (" (2)").
 * So a file's name is cut where it is made, by UTF-8 bytes, on a character,
 * the part that tells files apart (number, suffix, extension) kept (RT-163).
 */

/** The most bytes a file's name is made: 255, less what a browser adds. */
export const FILE_NAME_BYTES = 240;

const encoder = new TextEncoder();

/** A name's length in UTF-8 bytes. */
export const nameBytes = (text: string) => encoder.encode(text).length;

const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * The text cut to at most `most` UTF-8 bytes, never inside a character
 * (an emoji of several code points is one); spaces and dots a cut leaves
 * at the end go too, as no system keeps a name ending in them.
 */
export function cutToBytes(text: string, most: number): string {
  if (nameBytes(text) <= most) return text;
  let kept = '';
  let bytes = 0;
  for (const { segment } of characters.segment(text)) {
    const size = nameBytes(segment);
    if (bytes + size > most) break;
    kept += segment;
    bytes += size;
  }
  return kept.replace(/[\s.]+$/, '');
}

/** `stem` cut so it and `tail` (a suffix, an extension) fit; `tail` stays whole. */
export const fitFileName = (stem: string, tail = '') =>
  cutToBytes(stem, Math.max(0, FILE_NAME_BYTES - nameBytes(tail))) + tail;

/** The text's last characters, at most `most` UTF-8 bytes of them. */
function lastBytes(text: string, most: number): string {
  const parts = [...characters.segment(text)].map(({ segment }) => segment);
  let kept = '';
  let bytes = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    const size = nameBytes(parts[i]);
    if (bytes + size > most) break;
    kept = parts[i] + kept;
    bytes += size;
  }
  return kept;
}

/** What is kept of a long name's end: room for "-03", "@2x", "-Back". */
const END_BYTES = 48;

/**
 * A finished file name (a ZIP entry, a download) that fits: unchanged when
 * it does, else its middle gives way to "…", so its start, its end (the
 * number or suffix that tells files apart) and its extension stay.
 */
export function fittedFileName(name: string): string {
  if (nameBytes(name) <= FILE_NAME_BYTES) return name;
  const dot = name.lastIndexOf('.');
  const extension =
    dot > 0 && nameBytes(name.slice(dot)) <= 16 && !/\s/.test(name.slice(dot))
      ? name.slice(dot)
      : '';
  const stem = name.slice(0, name.length - extension.length);
  const end = lastBytes(stem, END_BYTES);
  const room = FILE_NAME_BYTES - nameBytes(extension) - nameBytes(end) - 3;
  return `${cutToBytes(stem.slice(0, stem.length - end.length), room)}…${end}${extension}`;
}
