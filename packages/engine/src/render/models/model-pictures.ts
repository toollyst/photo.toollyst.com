import {
  type AnswerHead,
  type AnswerPlanes,
  joinPlanes,
  planesIn,
} from '../../codecs/answer-file';
import type { RgbPicture } from '../../codecs/packed-picture';
import type { Size } from '../../core/types';
import { createCanvas } from '../canvas';
import { bring } from '../elsewhere';
import { packAnswer, packPicture, unpackAnswer, unpackPicture } from '../files';
import { type Scratch, scratchNow } from '../scratch';
import type { Keeping } from './answering';

/*
 * Worker only. What models answered of pictures, kept by what they were
 * given: the kind of work, the model, and the SHA-256 of the picture's own
 * pixels. The same is never asked twice, whoever asks: a strength moved, a
 * layer turned off and on, an undo, a proposal looked at, a photo's copy.
 * An answer is a picture (noise taken out, a hole filled, more pixels), or
 * planes of numbers (a mask, a depth, colors: `codecs/answer-file.ts`). A
 * model that draws in pieces keeps each as it comes (`layers/denoise`), so
 * one that is stopped goes on where it was.
 *
 * They are pixels in the worker's one memory budget (`cache.ts`): the least
 * recently used go to the disk's scratch, as steps' pixels do, since they
 * took minutes; only without room there are they let go. A photo holds
 * those its layers used until it closes; the window writes the ones its
 * document still uses beside the work and in a project (`pictureFile`), and
 * gives them back when that is opened (`givePicture`): the model then has
 * nothing to do.
 */

/** Bytes in memory, on the scratch, or both. */
type Kept = {
  data: Uint8ClampedArray<ArrayBuffer> | null;
  bytes: number;
  spill: { scratch: Scratch; name: Promise<string | null> } | null;
  reading: Promise<Uint8ClampedArray<ArrayBuffer> | null> | null;
};

export type ModelPicture = Size & {
  key: string;
  /** Its pieces while the model is at work, by their place in its order (RGB bytes). */
  pieces: Map<number, Kept>;
  /** The whole of it, once it is all there (RGB bytes, or its planes joined). */
  whole: Kept | null;
  /** What its planes are, when it is no picture (its size is 0 then). */
  head: AnswerHead | null;
  /** Its planes as they lie in memory. */
  planes: AnswerPlanes | null;
  /** Whoever asked for it holds its bytes until it is drawn (`Keeping`): it may go here any time. */
  isHeld: boolean;
  /** The file it came in, or was packed into. */
  file: Blob | null;
  /** The open photos whose layers used it. */
  photos: Set<object>;
  used: number;
};

const pictures = new Map<string, ModelPicture>();
let clock = 0;
let onKept: () => void = () => {};

/** Told when more is kept, to check the budget (`cache.ts`). */
export function whenModelPicturesKept(listener: () => void) {
  onKept = listener;
}

/** The picture by `key`, begun when there is none; `photo` holds it. */
export function modelPicture(
  key: string,
  { width, height }: Size,
  photo?: object,
): ModelPicture {
  let picture = pictures.get(key);
  if (!picture || picture.width !== width || picture.height !== height) {
    picture = {
      key,
      width,
      height,
      pieces: new Map(),
      whole: null,
      head: null,
      planes: null,
      isHeld: false,
      // Given before its size was known: read once it is asked for.
      file: picture?.width === 0 ? picture.file : null,
      photos: picture?.photos ?? new Set(),
      used: 0,
    };
    pictures.set(key, picture);
  }
  if (photo) picture.photos.add(photo);
  picture.used = ++clock;
  return picture;
}

/** The answer by `key`, brought from where its photo keeps it when it wasn't given (`elsewhere.ts`). */
async function answerHere(key: string): Promise<ModelPicture | undefined> {
  const known = pictures.get(key);
  if (known && isWhole(known)) return known;
  await bring('answer', key);
  return pictures.get(key);
}

/** The picture by `key` when all of it is there and `size`, in memory from now on; null when not: none is begun. */
export async function keptPicture(
  key: string,
  size: Size,
  photo?: object,
): Promise<ModelPicture | null> {
  const known = await answerHere(key);
  if (!known || !isWhole(known)) return null;
  const isIts = known.width === size.width && known.height === size.height;
  if (known.width && !isIts) return null;
  const picture = modelPicture(key, size, photo);
  return (await wholeOf(picture)) ? picture : null;
}

/** A picture kept with a work or in a project, as its file: read when a layer asks for it. */
export function givePicture(key: string, file: Blob, photo: object) {
  const known = pictures.get(key);
  if (known) {
    known.file ??= file;
    known.photos.add(photo);
    return;
  }
  pictures.set(key, {
    key,
    width: 0,
    height: 0,
    pieces: new Map(),
    whole: null,
    head: null,
    planes: null,
    isHeld: false,
    file,
    photos: new Set([photo]),
    used: ++clock,
  });
}

const keptOf = (data: Uint8ClampedArray<ArrayBuffer>): Kept => ({
  data,
  bytes: data.byteLength,
  spill: null,
  reading: null,
});

function forget(kept: Kept | null | undefined) {
  const spill = kept?.spill;
  if (!spill) return;
  void spill.name.then((name) => {
    if (name) spill.scratch.remove(name);
  });
}

/** Its bytes, read back from the scratch when they went there; null when they are lost. */
async function bytesOf(
  kept: Kept,
): Promise<Uint8ClampedArray<ArrayBuffer> | null> {
  if (kept.data) return kept.data;
  const { spill } = kept;
  if (!spill) return null;
  kept.reading ??= spill.name
    .then(async (name) =>
      name ? new Uint8ClampedArray(await spill.scratch.read(name)) : null,
    )
    .catch(() => null)
    .then((data) => {
      kept.reading = null;
      if (data) {
        kept.data = data;
        onKept();
      }
      return data;
    });
  return kept.reading;
}

/** Whether all of it is there, in memory or on the disk. */
export const isWhole = (picture: ModelPicture) =>
  !!picture.whole || !!picture.file;

/** Keeps one piece as the model gave it (RGB bytes, the picture's own from now on). */
export function keepPiece(
  picture: ModelPicture,
  index: number,
  data: Uint8ClampedArray<ArrayBuffer>,
) {
  picture.pieces.set(index, keptOf(data));
  picture.used = ++clock;
  onKept();
}

/** A piece's bytes; null, and forgotten, when they are lost: the model draws it again. */
export async function pieceOf(
  picture: ModelPicture,
  index: number,
): Promise<Uint8ClampedArray | null> {
  const kept = picture.pieces.get(index);
  const data = kept ? await bytesOf(kept) : null;
  if (kept && !data) picture.pieces.delete(index);
  return data;
}

/** Keeps the whole of it, in place of its pieces. */
export function keepWhole(
  picture: ModelPicture,
  data: Uint8ClampedArray<ArrayBuffer>,
) {
  forget(picture.whole);
  picture.whole = keptOf(data);
  for (const piece of picture.pieces.values()) forget(piece);
  picture.pieces.clear();
  picture.used = ++clock;
  onKept();
}

/** All of it, RGB bytes; null when it isn't all there, or its file can't be read: the model draws it again. */
export async function wholeOf(
  picture: ModelPicture,
): Promise<Uint8ClampedArray | null> {
  picture.used = ++clock;
  const data = picture.whole && (await bytesOf(picture.whole));
  if (data) return data;
  picture.whole = null;
  if (!picture.file) return null;
  try {
    const read = await unpackPicture(picture.file);
    if (read.width !== picture.width || read.height !== picture.height) {
      throw new Error('This file is of another picture.');
    }
    picture.whole = keptOf(read.data);
    onKept();
    return read.data;
  } catch {
    picture.file = null;
    return null;
  }
}

/* ---------- answers that are no pictures ---------- */

/** Keeps planes of numbers a model gave, as `key`, for `photo`. */
export function keepPlanes(key: string, planes: AnswerPlanes, photo?: object) {
  const known = pictures.get(key);
  if (known?.whole || known?.file) {
    if (photo) known.photos.add(photo);
    return;
  }
  const { head, bytes } = joinPlanes(planes);
  pictures.set(key, {
    key,
    width: 0,
    height: 0,
    pieces: new Map(),
    whole: keptOf(bytes),
    head,
    planes: null,
    isHeld: true,
    file: null,
    photos: new Set([...(known?.photos ?? []), ...(photo ? [photo] : [])]),
    used: ++clock,
  });
  onKept();
}

/** The planes kept as `key`, `photo` holding them from now on; null when they aren't there, or can't be read. */
async function keptPlanes(
  key: string,
  photo?: object,
): Promise<AnswerPlanes | null> {
  const known = await answerHere(key);
  if (!known || known.width || !isWhole(known)) return null;
  if (photo) known.photos.add(photo);
  known.used = ++clock;
  let bytes = known.whole && (await bytesOf(known.whole));
  if (!bytes) {
    known.whole = null;
    if (!known.file) return null;
    try {
      const read = await unpackAnswer(known.file);
      known.head = read.head;
      bytes = read.bytes;
      known.whole = keptOf(bytes);
      onKept();
    } catch {
      known.file = null;
      return null;
    }
  }
  if (!known.head) return null;
  // Read where they lie: again only once they were let go and came back.
  const [first] = Object.values(known.planes?.planes ?? {});
  if (first?.buffer !== bytes.buffer)
    known.planes = planesIn(known.head, bytes);
  return known.planes;
}

/** How a kind of answer that is planes of numbers is kept: `to` them, and `from` them again (throwing when they are of something else). */
export function planesKept<T>({
  to,
  from,
}: {
  to: (value: T) => AnswerPlanes;
  from: (planes: AnswerPlanes) => T;
}): Keeping<T> {
  const made = new WeakMap<AnswerPlanes, T>();
  return {
    async read(key, photo) {
      const planes = await keptPlanes(key, photo);
      if (!planes) return null;
      let value = made.get(planes);
      if (value === undefined) {
        try {
          value = from(planes);
        } catch {
          // A file of something else: it is asked again.
          pictures.delete(key);
          return null;
        }
        made.set(planes, value);
      }
      return value;
    },
    keep: (key, value, photo) => keepPlanes(key, to(value), photo),
  };
}

/** How a kind of answer that is a picture `size` big is kept: its RGB bytes. */
export const pictureKept = (
  size: Size,
): Keeping<Uint8ClampedArray<ArrayBuffer>> => ({
  async read(key, photo) {
    const picture = await keptPicture(key, size, photo);
    return (
      picture && ((await wholeOf(picture)) as Uint8ClampedArray<ArrayBuffer>)
    );
  },
  keep(key, value, photo) {
    const picture = modelPicture(key, size, photo);
    picture.isHeld = true;
    if (!isWhole(picture)) keepWhole(picture, value);
  },
});

/** Whether a file is there to read: one in a work's folder goes once the work doesn't use it. */
const isThere = (file: Blob) =>
  file
    .slice(0, 1)
    .arrayBuffer()
    .then(
      () => true,
      () => false,
    );

/** What a picture takes packed, about, by the pixel: a little over half its bytes. */
const PACKED_A_PIXEL = 2;

/**
 * The answer by `key` as a file nothing is lost in; null when it isn't all
 * here. One that would take about more than `most` bytes is `too large`,
 * and isn't packed for nothing: that takes seconds.
 */
export async function pictureFile(
  key: string,
  most = Number.POSITIVE_INFINITY,
): Promise<Blob | 'too large' | null> {
  const picture = pictures.get(key);
  if (!picture) return null;
  if (picture.file && (await isThere(picture.file))) {
    return picture.file.size > most ? 'too large' : picture.file;
  }
  picture.file = null;
  if (!picture.whole) return null;
  const about = picture.head
    ? picture.whole.bytes
    : picture.width * picture.height * PACKED_A_PIXEL;
  if (about > most) return 'too large';
  if (picture.head) {
    const bytes = await bytesOf(picture.whole);
    if (!bytes) return null;
    picture.file ??= await packAnswer(picture.head, bytes);
    return picture.file;
  }
  const data = await wholeOf(picture);
  if (!data) return null;
  const { width, height } = picture;
  const file = await packPicture({ width, height, data } as RgbPicture);
  // Kept on the disk by the browser, so its bytes may go from memory.
  picture.file ??= file;
  return file;
}

/** A photo closed: it holds none of them any more. */
export function letGoOfPictures(photo: object) {
  for (const picture of pictures.values()) picture.photos.delete(photo);
  onKept();
}

/** A photo has one no more: another took its place. */
export function letGoOfPicture(key: string, photo: object) {
  pictures.get(key)?.photos.delete(photo);
  onKept();
}

/* ---------- memory ---------- */

const keptIn = (picture: ModelPicture): Kept[] => [
  ...(picture.whole ? [picture.whole] : []),
  ...picture.pieces.values(),
];

/** Bytes of them in memory. */
export function modelPictureBytes(): number {
  let total = 0;
  for (const picture of pictures.values()) {
    for (const kept of keptIn(picture)) if (kept.data) total += kept.bytes;
  }
  return total;
}

/** Those no photo holds, let go for good. */
export function letGoSparePictures(): number {
  let freed = 0;
  for (const [key, picture] of pictures) {
    if (picture.photos.size) continue;
    for (const kept of keptIn(picture)) {
      if (kept.data) freed += kept.bytes;
      forget(kept);
    }
    pictures.delete(key);
  }
  return freed;
}

/** Those a photo used last: a layer's at full size and on the smaller copy. */
const AT_HAND = 2;

/** The pictures each photo used last, whose layers may be about to read them. */
function atHand(): Set<ModelPicture> {
  const latest = [...pictures.values()]
    .filter(({ isHeld }) => !isHeld)
    .sort((a, b) => b.used - a.used);
  const left = new Map<object, number>();
  return new Set(
    latest.filter(({ photos }) =>
      [...photos].reduce((any, photo) => {
        const more = left.get(photo) ?? AT_HAND;
        left.set(photo, more - 1);
        return any || more > 0;
      }, false),
    ),
  );
}

/**
 * Lets go of up to `bytes` of what photos hold, the least recently used
 * first: read back from their file or the scratch, where they go now when
 * there is room. `anyway`: those with no such place too, which the model
 * then draws again, but for those a photo's layers use as it is (`inUse`)
 * or used last: a layer that lost its picture before it was drawn would
 * have the model draw it without end.
 */
export function letGoModelPictures(
  bytes: number,
  anyway?: { inUse: ReadonlySet<string> },
): number {
  let freed = 0;
  const near = anyway ? atHand() : null;
  const scratch = scratchNow();
  let room = scratch?.free() ?? 0;
  const oldest = [...pictures.values()].sort((a, b) => a.used - b.used);
  for (const picture of oldest) {
    for (const kept of keptIn(picture)) {
      if (freed >= bytes) return freed;
      if (!kept.data) continue;
      const again = (kept === picture.whole && picture.file) || kept.spill;
      const lost =
        anyway && !anyway.inUse.has(picture.key) && !near?.has(picture);
      if (!again && scratch && room >= kept.bytes) {
        room -= kept.bytes;
        toScratch(kept, scratch);
        freed += kept.bytes;
      } else if (again || lost) {
        kept.data = null;
        freed += kept.bytes;
      }
    }
  }
  return freed;
}

/** Written to the scratch, and out of memory once it is there. */
function toScratch(kept: Kept, scratch: Scratch) {
  const { data } = kept;
  if (!data) return;
  const name = scratch.write(data).catch(() => null);
  kept.spill = { scratch, name };
  void name.then((written) => {
    if (written) kept.data = null;
    // No room after all: it stays in memory.
    else kept.spill = null;
  });
}

/* ---------- what a picture is known by ---------- */

/** The rows hashed at a time. */
const HASHED_ROWS = 512;
const hashes = new WeakMap<ImageBitmap, Promise<string>>();

export const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');

/**
 * The SHA-256 of a picture's pixels (of its bands' own, in turn), and its
 * size: the same on every device that decodes the photo to the same
 * pixels. Long enough to be told apart for good, kept on a disk.
 */
export function pixelsHash(bitmap: ImageBitmap): Promise<string> {
  let hash = hashes.get(bitmap);
  if (!hash) {
    hash = hashed(bitmap);
    hashes.set(bitmap, hash);
    hash.catch(() => hashes.delete(bitmap));
  }
  return hash;
}

async function hashed(bitmap: ImageBitmap): Promise<string> {
  const { width, height } = bitmap;
  const [canvas, context] = createCanvas(width, Math.min(height, HASHED_ROWS));
  context.globalCompositeOperation = 'copy';
  const digests: Promise<ArrayBuffer>[] = [];
  for (let top = 0; top < height; top += canvas.height) {
    context.drawImage(bitmap, 0, -top);
    const rows = Math.min(canvas.height, height - top);
    const { data } = context.getImageData(0, 0, width, rows);
    digests.push(crypto.subtle.digest('SHA-256', data));
  }
  const all = new Uint8Array(digests.length * 32);
  for (const [k, digest] of digests.entries()) {
    all.set(new Uint8Array(await digest), k * 32);
  }
  return `${width}x${height}-${hex(await crypto.subtle.digest('SHA-256', all))}`;
}
