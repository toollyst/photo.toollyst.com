/*
 * Photoshop brush files (.abr), written by code: a file's brushes as
 * descriptors with their pictures and patterns, as Photoshop 7 and later
 * keep them, and the oldest kind. For tests: no file of anyone's is kept.
 */

class Bytes {
  private readonly out: number[] = [];

  byte = (n: number) => this.put([n & 255]);
  int16 = (n: number) => this.put([(n >> 8) & 255, n & 255]);
  int32 = (n: number) =>
    this.put([24, 16, 8, 0].map((shift) => (n >>> shift) & 255));
  text = (text: string) => this.put([...text].map((c) => c.charCodeAt(0)));
  double(n: number) {
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, n);
    return this.put([...new Uint8Array(view.buffer)]);
  }
  /** Two bytes a letter, how many first. */
  words(text: string) {
    this.int32(text.length);
    for (const letter of text) this.int16(letter.charCodeAt(0));
    return this;
  }
  put(bytes: ArrayLike<number>) {
    for (let i = 0; i < bytes.length; i++) this.out.push(bytes[i]);
    return this;
  }
  /** How long it is, then it, to a whole number of `every`. */
  sized(bytes: ArrayLike<number>, every = 1) {
    this.int32(bytes.length).put(bytes);
    while (every > 1 && this.out.length % every) this.byte(0);
    return this;
  }
  get bytes() {
    return Uint8Array.from(this.out);
  }
}

type Unit = { unit: '#Prc' | '#Pxl' | '#Ang'; value: number };
export type AbrValue =
  | number
  | boolean
  | string
  | Unit
  | { enum: [string, string] }
  | AbrObject
  | AbrObject[];
export type AbrObject = { is: string; [key: string]: AbrValue };

export const prc = (value: number): Unit => ({ unit: '#Prc', value });
export const pxl = (value: number): Unit => ({ unit: '#Pxl', value });
export const ang = (value: number): Unit => ({ unit: '#Ang', value });

const key = (to: Bytes, name: string) =>
  name.length === 4 ? to.int32(0).text(name) : to.int32(name.length).text(name);

function object(to: Bytes, { is, ...values }: AbrObject): Bytes {
  key(to.words(''), is);
  const entries = Object.entries(values);
  to.int32(entries.length);
  for (const [name, value] of entries) {
    key(to, name);
    if (typeof value === 'number') to.text('long').int32(value);
    else if (typeof value === 'boolean') to.text('bool').byte(value ? 1 : 0);
    else if (typeof value === 'string') to.text('TEXT').words(value);
    else if (Array.isArray(value)) {
      to.text('VlLs').int32(value.length);
      for (const each of value) object(to.text('Objc'), each);
    } else if ('unit' in value) {
      const { unit, value: number } = value as Unit;
      to.text('UntF').text(unit).double(number);
    } else if ('enum' in value) {
      const [type, name] = (value as { enum: [string, string] }).enum;
      key(key(to.text('enum'), type), name);
    } else object(to.text('Objc'), value as AbrObject);
  }
  return to;
}

export type AbrPicture = {
  id: string;
  width: number;
  height: number;
  data: Uint8Array;
};

const pascal = (to: Bytes, text: string) => to.byte(text.length).text(text);

/** A brush file as Photoshop 7 and later write them. */
export function abrFile({
  brushes,
  tips = [],
  patterns = [],
}: {
  brushes: AbrObject[] | null;
  tips?: AbrPicture[];
  patterns?: AbrPicture[];
}): Uint8Array {
  const file = new Bytes().int16(6).int16(2);
  const part = (kind: string, bytes: Uint8Array) =>
    file.text('8BIM').text(kind).sized(bytes);
  const samples = new Bytes();
  for (const { id, width, height, data } of tips) {
    const tip = pascal(new Bytes(), id).put(new Uint8Array(264));
    tip.int32(0).int32(0).int32(height).int32(width);
    samples.sized(tip.int16(8).byte(0).put(data).bytes, 4);
  }
  part('samp', samples.bytes);
  const grains = new Bytes();
  for (const { id, width, height, data } of patterns) {
    const all = new Bytes().int32(1).int32(1).int16(0).int16(0).words(id);
    pascal(all, id).int32(3);
    const plane = new Bytes().int32(8).int32(0).int32(0);
    plane.int32(height).int32(width).int16(8).byte(0).put(data);
    const channels = new Bytes().int32(0).int32(0).int32(height).int32(width);
    channels.int32(1).int32(1).sized(plane.bytes).int32(0).int32(0);
    grains.sized(all.sized(channels.bytes).bytes, 4);
  }
  if (patterns.length) part('patt', grains.bytes);
  if (brushes) {
    const said = new Bytes().int32(16);
    part('desc', object(said, { is: 'null', Brsh: brushes }).bytes);
  }
  return file.bytes;
}

/** A row in PackBits: runs of three and more, the rest as they are. */
function packed(row: Uint8Array): number[] {
  const out: number[] = [];
  let at = 0;
  while (at < row.length) {
    let run = 1;
    while (run < 128 && row[at + run] === row[at]) run++;
    if (run > 2) {
      out.push(257 - run, row[at]);
      at += run;
      continue;
    }
    const from = at;
    while (
      at < row.length &&
      at - from < 128 &&
      !(row[at] === row[at + 1] && row[at] === row[at + 2])
    ) {
      at++;
    }
    out.push(at - from - 1, ...row.subarray(from, at));
  }
  return out;
}

/** A brush file of the oldest kind: a round tip, then pictures, their rows packed. */
export function oldAbrFile(
  version: 1 | 2,
  tips: readonly (Omit<AbrPicture, 'id'> & { name: string })[],
): Uint8Array {
  const file = new Bytes().int16(version).int16(tips.length + 1);
  file
    .int16(1)
    .sized(
      new Bytes().int32(0).int16(30).int16(24).int16(50).int16(45).int16(80)
        .bytes,
    );
  for (const { name, width, height, data } of tips) {
    const tip = new Bytes().int32(0).int16(40);
    if (version === 2) tip.words(`${name}\0`);
    tip.byte(1).int16(0).int16(0).int16(height).int16(width);
    tip.int32(0).int32(0).int32(height).int32(width).int16(8).byte(1);
    const rows = Array.from({ length: height }, (_, y) =>
      packed(data.subarray(y * width, (y + 1) * width)),
    );
    for (const row of rows) tip.int16(row.length);
    for (const row of rows) tip.put(row);
    file.int16(2).sized(tip.bytes);
  }
  return file.bytes;
}
