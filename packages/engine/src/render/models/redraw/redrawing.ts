import {
  ramp,
  type Tile,
  tilePlanes,
  tilesOf,
} from '../../../core/pixels/tiles';
import type { Size } from '../../../core/types';
import type { RenderContext } from '../../../layers/define';
import type { PixelBox } from '../../../retouch/pixels';
import { breath } from '../../breath';
import { pin, unpin } from '../../cache';
import { createCanvas } from '../../canvas';
import { handStill, handTime } from '../../screen/hand';
import { STALE } from '../../state';
import {
  type Asker,
  keysFor,
  NOT_KEPT,
  type Question,
  tellUsed,
} from '../answering';
import {
  isWhole,
  keepPiece,
  keepWhole,
  keptPicture,
  type ModelPicture,
  modelPicture,
  pieceOf,
  pixelsHash,
} from '../model-pictures';
import { openModel, type PixelModel } from './pixel-model';
import { nextTile, TilePace } from './tile-order';

/*
 * Worker only. Models that draw a picture again (`pixel-model.ts`) at work:
 * which pictures they are asked for, a tile at a time in the order they are wanted (`tile-order.ts`), and what
 * is there so far. A drawing asks and goes on (the screen's: it shows what
 * there is, and is drawn again as tiles come), or waits for all of it (the
 * photo's full-size run). Nobody who wants a picture any more: no more of
 * its tiles go to the model; the ones that came are kept
 * (`model-pictures.ts`), and it goes on from there when asked again.
 */

/** Tiles taken at once: the next one is ready while the model draws the last, so the model never waits for it. */
const AHEAD = 2;

/** Who wants a picture drawn again. */
export type Asked = {
  /** The picture under the layer, held open while it is wanted. */
  input: ImageBitmap;
  /** Which drawing of the photo asks: the screen's smaller copy, its part in full pixels, or the full-size run. */
  by: 'copy' | 'part' | 'run';
  /** The photo it is for (any object of its own when for none). */
  photo: object;
  /** What the layer is made from: a failure is told once for each. */
  chain: string;
  wanted: () => boolean;
  /** The part of the picture on the screen in its own pixels, to do first. */
  seen: () => PixelBox | null;
  /** The photo's other size, whose tiles are to come too: the full one for its smaller copy, the copy for its part. */
  other?: Size;
  progress: RenderContext['progress'];
  /** A tile came where `box` lies; `all`: the last. */
  came?: (box: PixelBox, all: boolean) => void;
};

type Waiting = { resolve: () => void; reject: (error: unknown) => void };
type Ask = Asked & {
  model: PixelModel;
  picture: ModelPicture;
  tiles: readonly Tile[];
  waiting: Waiting[];
};

const asks = new Set<Ask>();
/** Tiles at the model, by picture. */
const sent = new Map<ModelPicture, Set<number>>();
const paces = new Map<PixelModel, TilePace>();
function paceOf(model: PixelModel): TilePace {
  const pace = paces.get(model) ?? new TilePace();
  paces.set(model, pace);
  return pace;
}
let out = 0;
/** The tile at a model, one at a time: the next goes once it is back. */
let atModel: Promise<unknown> = Promise.resolve();
/** What each model is doing, for those who wait on it. */
const doings = new Map<PixelModel, string>();
/** What went wrong with a picture's tiles, for the layer it did for. */
const failures = new WeakMap<ModelPicture, { chain: string; error: unknown }>();

const grids = new WeakMap<ModelPicture, readonly Tile[]>();
export function tilesFor(
  { tile, overlap }: PixelModel,
  picture: ModelPicture,
): readonly Tile[] {
  let tiles = grids.get(picture);
  if (!tiles) {
    tiles = tilesOf(picture.width, picture.height, tile, overlap);
    grids.set(picture, tiles);
  }
  return tiles;
}

/** What is asked of a model about a picture; `named` is which of the pictures it is asked about for one layer. */
const questionOf = (
  { item, missing }: PixelModel,
  input: ImageBitmap,
  named?: string,
): Question => ({
  kind: item,
  item,
  ...(named ? { ask: named } : {}),
  on: input,
  hash: () => pixelsHash(input),
  missing,
});

/**
 * What the model draws of a picture, as far as it has: one that is all
 * there, whichever model drew it, when it is the step's own; else known by
 * the picture's pixels and the model, which goes on with it.
 */
export async function redrawnOf(
  model: PixelModel,
  input: ImageBitmap,
  photo?: object,
  asker?: Asker,
  named?: string,
): Promise<ModelPicture> {
  const size = { width: input.width, height: input.height };
  let last = '';
  for await (const key of keysFor(questionOf(model, input, named), asker)) {
    last = key;
    const whole = await keptPicture(key, size, photo);
    if (whole) return whole;
  }
  if (asker?.answers.keptOnly) throw NOT_KEPT;
  return modelPicture(last, size, photo);
}

/** The layer is drawn with all of `picture`, what the model drew of `input`. */
export const tellRedrawn = (
  model: PixelModel,
  input: ImageBitmap,
  picture: ModelPicture,
  asker: Asker | undefined,
  named?: string,
) => tellUsed(questionOf(model, input, named), picture.key, asker);

const isAt = (picture: ModelPicture, index: number) =>
  picture.pieces.has(index) || !!sent.get(picture)?.has(index);

/**
 * Asks for the rest of `picture`. The same drawing of a photo asking again
 * takes the place of its last ask. Throws what went wrong when it did for
 * this very layer already.
 */
export function ask(
  model: PixelModel,
  picture: ModelPicture,
  asked: Asked,
): Ask {
  const failure = failures.get(picture);
  if (failure?.chain === asked.chain) throw failure.error;
  failures.delete(picture);
  pin([asked.input]);
  const ask: Ask = {
    ...asked,
    model,
    picture,
    tiles: tilesFor(model, picture),
    waiting: [],
  };
  asks.add(ask);
  for (const each of asks) {
    const last =
      each !== ask &&
      each.model === model &&
      each.photo === asked.photo &&
      each.by === asked.by &&
      !each.waiting.length;
    if (last) drop(each);
  }
  tellFar(asked.photo, model);
  pump();
  return ask;
}

/** Whether the screen's drawing of a photo asked for a layer's picture already: it is drawn again as tiles come. */
export const isOnScreen = ({ photo, chain }: Pick<Asked, 'photo' | 'chain'>) =>
  [...asks].some(
    (each) => each.photo === photo && each.chain === chain && each.by !== 'run',
  );

/** Asks for the rest of `picture`, and waits until it is all there. */
export async function allOf(
  model: PixelModel,
  picture: ModelPicture,
  asked: Asked,
) {
  while (!isWhole(picture)) {
    const mine = ask(model, picture, asked);
    await new Promise<void>((resolve, reject) => {
      mine.waiting.push({ resolve, reject });
      // Everything was at the model already: nothing else would say so.
      pump();
    });
  }
}

function drop(ask: Ask, error: unknown = STALE) {
  if (!asks.delete(ask)) return;
  unpin([ask.input]);
  for (const { reject } of ask.waiting) reject(error);
}

const isWanted = (picture: ModelPicture) =>
  [...asks].some((each) => each.picture === picture && each.wanted());

/** Sends tiles to the model while there are any and it has room. */
function pump() {
  for (const each of asks) if (!each.wanted()) drop(each);
  while (out < AHEAD) {
    const next = nextTile(
      // The last to ask first, among those as pressing: the photo at hand.
      [...asks].reverse().map((each) => ({
        picture: each,
        tiles: each.tiles,
        has: (index) => isAt(each.picture, index),
        seen: each.seen(),
        copy: each.by === 'copy',
      })),
    );
    if (!next) return;
    void send(next.picture, next.tile, next.index);
  }
}

async function send(ask: Ask, tile: Tile, index: number) {
  const { model, picture, input } = ask;
  const pace = paceOf(model);
  const at = sent.get(picture) ?? new Set();
  sent.set(picture, at.add(index));
  out++;
  try {
    const planes = planesOf(input, tile, model.tile);
    const { draw, opened } = await openModel(model, (message) =>
      say(model, message),
    );
    if (opened) pace.opened();
    const drawing = atModel.then(async () => {
      // It holds the GPU for seconds: not while a hand moves a value. One
      // that moves meanwhile, the model rests for (`patient`).
      await handStill();
      if (!isWanted(picture)) return null;
      const started = performance.now() - handTime();
      const drawn = await draw(planes);
      pace.landed(started + handTime(), performance.now());
      return drawn;
    });
    atModel = drawing.catch(() => {});
    const drawn = await drawing;
    if (!drawn) return;
    keepPiece(picture, index, bytesOfTile(drawn, tile, model.tile));
    await landed(model, picture, tile);
  } catch (error) {
    failed(picture, error);
  } finally {
    at.delete(index);
    out--;
    pump();
  }
}

/** Tells everyone who waits what it is doing now. */
function say(model: PixelModel, message: string) {
  if (message === (doings.get(model) ?? model.doing)) return;
  doings.set(model, message);
  const mine = [...asks].filter((each) => each.model === model);
  for (const photo of new Set(mine.map((each) => each.photo))) {
    tellFar(photo, model);
  }
}

/** The model's own view of a tile: the picture there, mirrored past its edges when it is smaller. */
function planesOf(input: ImageBitmap, tile: Tile, side: number): Float32Array {
  const { x, y, width, height } = tile;
  const [, context] = createCanvas(width, height);
  context.drawImage(input, -x, -y);
  const { data } = context.getImageData(0, 0, width, height);
  return tilePlanes(
    { width, height, data },
    { x: 0, y: 0, width: side, height: side },
  );
}

/** What the model drew of a tile as RGB bytes, the mirrored edges left out. */
function bytesOfTile(
  planes: ArrayLike<number>,
  { width, height }: Tile,
  side: number,
): Uint8ClampedArray<ArrayBuffer> {
  const plane = side * side;
  const out = new Uint8ClampedArray(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = y * side + x;
      const to = (y * width + x) * 3;
      out[to] = planes[from] * 255;
      out[to + 1] = planes[plane + from] * 255;
      out[to + 2] = planes[2 * plane + from] * 255;
    }
  }
  return out;
}

async function landed(model: PixelModel, picture: ModelPicture, tile: Tile) {
  if (picture.pieces.size === tilesFor(model, picture).length) {
    await join(model, picture);
  }
  const all = isWhole(picture);
  const mine = [...asks].filter((each) => each.picture === picture);
  for (const photo of new Set(mine.map((each) => each.photo))) {
    tellFar(photo, model);
  }
  for (const each of mine) {
    if (each.wanted()) each.came?.(tile, all);
    if (!all) continue;
    for (const { resolve } of each.waiting.splice(0)) resolve();
    drop(each);
  }
}

function failed(picture: ModelPicture, error: unknown) {
  for (const each of asks) {
    if (each.picture !== picture) continue;
    failures.set(picture, { chain: each.chain, error });
    drop(each, error);
    // The screen's drawing says it too, as the layer's own failure.
    if (each.wanted()) each.came?.(boxOf(picture), true);
  }
}

const boxOf = ({ width, height }: Size): PixelBox => ({
  x: 0,
  y: 0,
  width,
  height,
});

/** Its tiles put together as one picture, in their order; one lost meanwhile is drawn again. */
async function join(model: PixelModel, picture: ModelPicture) {
  const { width, height } = picture;
  const whole = new Uint8ClampedArray(width * height * 3);
  for (const [index, tile] of tilesFor(model, picture).entries()) {
    const piece = await pieceOf(picture, index);
    if (!piece) return;
    layTile(whole, boxOf(picture), piece, tile);
    await breath();
  }
  keepWhole(picture, whole);
}

/**
 * A tile faded in over what is under it across what the tiles before it
 * cover (`core/pixels/tiles.ts`'s ramps), where it meets `box`, whose RGB bytes
 * `into` holds.
 */
export function layTile(
  into: Uint8ClampedArray,
  box: PixelBox,
  piece: Uint8ClampedArray,
  { x, y, width, height, left, top }: Tile,
) {
  const from = Math.max(x, box.x);
  const to = Math.min(x + width, box.x + box.width);
  const end = Math.min(y + height, box.y + box.height);
  for (let row = Math.max(y, box.y); row < end; row++) {
    const wy = ramp(row - y, top);
    let p = ((row - y) * width + from - x) * 3;
    let q = ((row - box.y) * box.width + from - box.x) * 3;
    for (let column = from; column < to; column++, p += 3, q += 3) {
      const w = wy * ramp(column - x, left);
      if (w === 1) {
        into[q] = piece[p];
        into[q + 1] = piece[p + 1];
        into[q + 2] = piece[p + 2];
        continue;
      }
      for (let c = 0; c < 3; c++) {
        into[q + c] = piece[p + c] * w + into[q + c] * (1 - w);
      }
    }
  }
}

/** Whether a picture is `size`, told from the other by a rounded scale. */
const isAbout = (picture: Size, size: Size) =>
  Math.abs(picture.width - size.width) < 3 &&
  Math.abs(picture.height - size.height) < 3;

const sizeOf = (by: Asked['by']) => (by === 'copy' ? 'copy' : 'full');

/** The picture of each of a photo's sizes last asked for, counted in how far it is. */
type Counted = Partial<Record<'copy' | 'full', ModelPicture>>;
const counted = new WeakMap<object, Map<PixelModel, Counted>>();

/** Tells a photo's drawings how many tiles of both its sizes are there, and how long the rest takes. */
function tellFar(photo: object, model: PixelModel) {
  const mine = [...asks].filter(
    (each) => each.photo === photo && each.model === model && each.wanted(),
  );
  if (!mine.length) return;
  const models = counted.get(photo) ?? new Map<PixelModel, Counted>();
  counted.set(photo, models);
  const last = models.get(model) ?? {};
  models.set(model, last);
  for (const each of mine) last[sizeOf(each.by)] = each.picture;
  // The size nobody asked for yet: its tiles follow all the same.
  const first = mine.find((each) => each.other);
  let done = 0;
  let total = 0;
  for (const size of ['copy', 'full'] as const) {
    const picture = last[size];
    // A photo small enough is its own copy: one picture, counted once.
    if (size === 'full' && picture && picture === last.copy) continue;
    const other = first && sizeOf(first.by) !== size ? first.other : undefined;
    const isIt =
      picture &&
      (mine.some((each) => each.picture === picture) ||
        (other ? isAbout(picture, other) : isWhole(picture)));
    if (isIt) {
      const tiles = tilesFor(model, picture).length;
      done += isWhole(picture) ? tiles : picture.pieces.size;
      total += tiles;
    } else if (other) {
      total += tilesOf(
        other.width,
        other.height,
        model.tile,
        model.overlap,
      ).length;
    }
  }
  const left = paceOf(model).left(total - done);
  const doing = doings.get(model) ?? model.doing;
  for (const each of mine) each.progress(done, total, left, doing);
}
