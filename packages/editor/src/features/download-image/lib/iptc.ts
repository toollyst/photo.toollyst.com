import type { Said } from '../../../shared/lib/xmp';

/*
 * What was said about a photo as IPTC's own records (IIM), which older
 * programs and picture desks read where they don't read XMP: the same
 * words, each as long as the standard lets it be, in UTF-8.
 */

const encoder = new TextEncoder();

/** Text in at most `most` bytes, never part of a letter. */
function within(text: string, most: number): Uint8Array {
  let end = text.length;
  let bytes = encoder.encode(text);
  while (bytes.length > most) {
    // Every byte too many is a third of a letter at the least.
    end -= Math.max(1, Math.floor((bytes.length - most) / 3));
    // Between the halves of an emoji is no place to stop.
    if (/[\uD800-\uDBFF]/.test(text[end - 1] ?? '')) end -= 1;
    bytes = encoder.encode(text.slice(0, end));
  }
  return bytes;
}

function record(kind: number, field: number, value: Uint8Array): number[] {
  return [0x1c, kind, field, value.length >> 8, value.length & 0xff, ...value];
}

/** The records, by the standard's field numbers and lengths. */
export function iptcRecords(said: Said): Uint8Array<ArrayBuffer> {
  const text = (field: number, value: string | null, most: number) =>
    value ? record(2, field, within(value, most)) : [];
  return Uint8Array.from([
    // The words are UTF-8 (ESC % G), and which version this is.
    ...record(1, 90, Uint8Array.of(0x1b, 0x25, 0x47)),
    ...record(2, 0, Uint8Array.of(0, 4)),
    ...text(5, said.title, 64),
    ...said.keywords.flatMap((each) => text(25, each, 64)),
    ...text(80, said.creator, 32),
    ...text(116, said.copyright, 128),
    ...text(120, said.caption, 2000),
  ]);
}
