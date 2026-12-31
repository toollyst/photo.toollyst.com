import type { Page } from '@playwright/test';

/*
 * Photos whose files say where the camera focused, as a Sony writes it in
 * its notes (docs/build/items/N-09.md).
 */

type Focused = {
  /** Its size as stored. */
  size: [width: number, height: number];
  /** Where, in pixels of that; none: the camera is no camera we know. */
  at?: [x: number, y: number];
  /** EXIF's: 6 is a camera held upright. */
  orientation?: number;
};

type Entry = [tag: number, type: 2 | 3 | 4 | 7, data: Buffer];

const shorts = (...list: number[]) => {
  const bytes = Buffer.alloc(list.length * 2);
  list.forEach((n, i) => {
    bytes.writeUInt16LE(n, i * 2);
  });
  return bytes;
};
const long = (n: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(n);
  return bytes;
};
const text = (words: string) => Buffer.from(`${words}\0`, 'latin1');

/** A TIFF directory that stands at `at`, what its entries point at after it. */
function directory(entries: Entry[], at: number): Buffer {
  const head = Buffer.alloc(2 + entries.length * 12 + 4);
  head.writeUInt16LE(entries.length);
  const data: Buffer[] = [];
  let next = at + head.length;
  entries.forEach(([tag, type, bytes], i) => {
    const entry = 2 + i * 12;
    head.writeUInt16LE(tag, entry);
    head.writeUInt16LE(type, entry + 2);
    const each = type === 3 ? 2 : type === 4 ? 4 : 1;
    head.writeUInt32LE(bytes.length / each, entry + 4);
    if (bytes.length <= 4) {
      bytes.copy(head, entry + 8);
      return;
    }
    head.writeUInt32LE(next, entry + 8);
    data.push(bytes);
    next += bytes.length;
  });
  return Buffer.concat([head, ...data]);
}

function exif({ size, at, orientation = 1 }: Focused): Buffer {
  const first = (inside: number) =>
    directory(
      [
        [0x010f, 2, text('SONY')],
        [0x0110, 2, text('ILCE-7M4')],
        [0x0112, 3, shorts(orientation)],
        [0x8769, 4, long(inside)],
      ],
      8,
    );
  const inside = 8 + first(0).length;
  // Its notes come first after its own three entries.
  const notes = inside + 2 + 3 * 12 + 4;
  const said: Entry[] = at
    ? [
        [0x201b, 7, Buffer.of(2)],
        [0x2027, 3, shorts(...size, ...at)],
        [0x2037, 7, shorts(size[0] / 20, size[1] / 20, 257)],
      ]
    : [];
  const block = Buffer.concat([
    Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0]),
    first(inside),
    directory(
      [
        [0x927c, 7, directory(said, notes)],
        [0xa002, 4, long(size[0])],
        [0xa003, 4, long(size[1])],
      ],
      inside,
    ),
  ]);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(block.length + 8);
  return Buffer.concat([
    Buffer.of(0xff, 0xe1),
    length,
    Buffer.from('Exif\0\0', 'latin1'),
    block,
  ]);
}

/** A JPEG that says where it was focused, a red square there. */
export async function focused(page: Page, photo: Focused): Promise<Buffer> {
  const base64 = await page.evaluate(async ({ size, at }) => {
    const canvas = new OffscreenCanvas(...size);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = '#3c5a78';
    context.fillRect(0, 0, ...size);
    if (at) {
      context.fillStyle = '#ff0000';
      context.fillRect(at[0] - 8, at[1] - 8, 16, 16);
    }
    const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  }, photo);
  const jpeg = Buffer.from(base64, 'base64');
  return Buffer.concat([jpeg.subarray(0, 2), exif(photo), jpeg.subarray(2)]);
}
