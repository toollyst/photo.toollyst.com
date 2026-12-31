/*
 * What a model said of a picture that isn't itself one (a mask's
 * likelihoods, a depth, the points of faces), kept as it gave it: planes of
 * numbers, every bit of them, and a few words about them. Written beside a
 * photo's work and in a project file (`render/models/model-pictures.ts`), so no
 * model is asked again: 0.1 to 3 MB each.
 *
 * The layout, little endian: `TANS`, a version, three zero bytes, the
 * length of the head, the head (JSON: what is said of the planes, and each
 * plane's name, type and length), then the planes in that order, deflated
 * as one. A float plane goes by the place of its bytes, all the first
 * bytes, then all the second: next to each other they are alike, and it
 * takes a quarter less.
 */

/** Numbers as a model gave them, and what they are of (JSON). */
export type AnswerPlanes = {
  about: unknown;
  planes: Readonly<Record<string, Float32Array | Uint8ClampedArray>>;
};

/** A plane of a file: floats, or bytes. */
type PlaneHead = { name: string; type: 'f32' | 'u8'; length: number };

/** What a file says of its planes. */
export type AnswerHead = { about: unknown; planes: PlaneHead[] };

const MAGIC = 0x534e4154;
const VERSION = 1;
const HEADER = 12;
/** More than any head there is: the points of a hundred faces are 300 KB. */
const HEAD_MOST = 64 * 1024 * 1024;

const sizeOf = ({ type, length }: PlaneHead) =>
  type === 'f32' ? length * 4 : length;

/** The bytes the planes of a head take. */
export const planesSize = ({ planes }: AnswerHead) =>
  planes.reduce((sum, plane) => sum + sizeOf(plane), 0);

/** The planes as one run of bytes, the floats first so each lies where it can be read. */
export function joinPlanes({ about, planes }: AnswerPlanes): {
  head: AnswerHead;
  bytes: Uint8ClampedArray<ArrayBuffer>;
} {
  const list = Object.entries(planes).map(([name, data]) => ({
    name,
    data,
    type: data instanceof Float32Array ? ('f32' as const) : ('u8' as const),
    length: data.length,
  }));
  list.sort((a, b) => Number(a.type === 'u8') - Number(b.type === 'u8'));
  const head = {
    about,
    planes: list.map(({ name, type, length }) => ({ name, type, length })),
  };
  const bytes = new Uint8ClampedArray(planesSize(head));
  let at = 0;
  for (const { data } of list) {
    bytes.set(
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      at,
    );
    at += data.byteLength;
  }
  return { head, bytes };
}

/** The planes where they lie in that run, read as they are, never copied. */
export function planesIn(
  { about, planes }: AnswerHead,
  bytes: Uint8ClampedArray<ArrayBuffer>,
): AnswerPlanes {
  let at = bytes.byteOffset;
  return {
    about,
    planes: Object.fromEntries(
      planes.map((plane) => {
        const from = at;
        at += sizeOf(plane);
        const read = plane.type === 'f32' ? Float32Array : Uint8ClampedArray;
        return [plane.name, new read(bytes.buffer, from, plane.length)];
      }),
    ),
  };
}

/** Each float plane's bytes by their place, or, `back`, put together again. */
function byPlace(
  { planes }: AnswerHead,
  bytes: Uint8Array | Uint8ClampedArray,
  back = false,
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(bytes.length);
  let start = 0;
  for (const plane of planes) {
    const size = sizeOf(plane);
    if (plane.type === 'u8') {
      out.set(bytes.subarray(start, start + size), start);
    } else {
      const { length } = plane;
      for (let place = 0; place < 4; place++) {
        for (let i = 0; i < length; i++) {
          const inFloat = start + i * 4 + place;
          const inPlace = start + place * length + i;
          if (back) out[inFloat] = bytes[inPlace];
          else out[inPlace] = bytes[inFloat];
        }
      }
    }
    start += size;
  }
  return out;
}

/** The file of planes joined (`joinPlanes`), `deflate`d as zlib. */
export async function answerFile(
  head: AnswerHead,
  bytes: Uint8ClampedArray,
  deflate: (bytes: Uint8Array) => Promise<Uint8Array>,
): Promise<Blob> {
  const words = new TextEncoder().encode(JSON.stringify(head));
  const header = new DataView(new ArrayBuffer(HEADER));
  header.setUint32(0, MAGIC, true);
  header.setUint8(4, VERSION);
  header.setUint32(8, words.length, true);
  const packed = await deflate(byPlace(head, bytes));
  return new Blob([header.buffer, words, packed as BlobPart]);
}

const isPlane = (value: unknown): value is PlaneHead => {
  const { name, type, length } = (value ?? {}) as Partial<PlaneHead>;
  return (
    typeof name === 'string' &&
    (type === 'f32' || type === 'u8') &&
    Number.isInteger(length) &&
    (length as number) >= 0
  );
};

/** What such a file has, `inflate`d; throws when it isn't one, or is cut short. */
export async function readAnswerFile(
  file: Blob,
  inflate: (packed: Blob, most: number) => Promise<Uint8Array>,
): Promise<{ head: AnswerHead; bytes: Uint8ClampedArray<ArrayBuffer> }> {
  const broken = () => new Error('This is not an answer the app kept.');
  if (file.size < HEADER) throw broken();
  const header = new DataView(await file.slice(0, HEADER).arrayBuffer());
  const length = header.getUint32(8, true);
  if (
    header.getUint32(0, true) !== MAGIC ||
    header.getUint8(4) !== VERSION ||
    length > Math.min(HEAD_MOST, file.size - HEADER)
  ) {
    throw broken();
  }
  const words = await file.slice(HEADER, HEADER + length).text();
  const head = JSON.parse(words) as AnswerHead;
  if (!Array.isArray(head.planes) || !head.planes.every(isPlane)) {
    throw broken();
  }
  const size = planesSize(head);
  const packed = await inflate(file.slice(HEADER + length), size);
  if (packed.length !== size) throw broken();
  const bytes = byPlace(head, packed, true);
  return { head, bytes: new Uint8ClampedArray(bytes.buffer) };
}
