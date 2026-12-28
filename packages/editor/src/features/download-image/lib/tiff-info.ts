import { directoryAt, type TiffEntry, type TiffForm } from './exif';

/*
 * Words put in a TIFF as Photoshop has them there: a new main directory at
 * the end of the file, all of the old one's entries in it and the words'
 * beside them, and the file's head pointing at it. The picture is where it
 * was, never read, whatever its size.
 */

const read = async (blob: Blob, from: number, to: number) =>
  new Uint8Array(await blob.slice(from, to).arrayBuffer());

/** The TIFF with these entries in its main directory, in place of those of their tags; null when it isn't one, or is one of several pictures. */
export async function intoTiff(
  blob: Blob,
  entriesFor: (form: TiffForm) => TiffEntry[],
): Promise<Blob | null> {
  const head = await read(blob, 0, 16);
  const little = head[0] === 0x49;
  if (head.length < 16 || head[0] !== head[1]) return null;
  const view = new DataView(head.buffer);
  const kind = view.getUint16(2, little);
  if (kind !== 42 && kind !== 43) return null;
  const big = kind === 43;
  const form = { little, big };
  const long = (from: DataView, at: number) =>
    big ? Number(from.getBigUint64(at, little)) : from.getUint32(at, little);
  const word = big ? 8 : 4;
  const at = long(view, big ? 8 : 4);
  const counted = new DataView((await read(blob, at, at + 8)).buffer);
  const count = big ? long(counted, 0) : counted.getUint16(0, little);
  const first = at + (big ? 8 : 2);
  const row = 4 + word * 2;
  const rows = await read(blob, first, first + count * row + word);
  const table = new DataView(rows.buffer);
  if (long(table, count * row)) return null;
  const added = entriesFor(form);
  const taken = new Set(added.map(({ tag }) => tag));
  const kept = [...Array(count).keys()].flatMap((i): TiffEntry[] => {
    const from = i * row;
    const tag = table.getUint16(from, little);
    if (taken.has(tag)) return [];
    return [
      {
        tag,
        type: table.getUint16(from + 2, little),
        count: long(table, from + 4),
        // What it holds, or where in the file: the same there.
        value: rows.slice(from + 4 + word, from + row),
      },
    ];
  });
  const pad = blob.size % 2;
  const place = blob.size + pad;
  if (!big && place > 0xffff_0000) return null;
  const start = head.slice(0, big ? 16 : 8);
  const pointer = new DataView(start.buffer);
  if (big) pointer.setBigUint64(8, BigInt(place), little);
  else pointer.setUint32(4, place, little);
  return new Blob(
    [
      start,
      blob.slice(start.length),
      new Uint8Array(pad),
      directoryAt(place, [...kept, ...added], form),
    ],
    { type: blob.type },
  );
}
