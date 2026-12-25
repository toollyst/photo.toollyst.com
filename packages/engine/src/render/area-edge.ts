import { stableStringify } from '../core/hash';
import type { Size } from '../core/types';
import type { PixelBox } from '../retouch/pixels';
import { EdgeWork, laidSize } from '../selection/edging/edged';
import { onlyIn, PixelBlocks } from '../selection/edging/pixels';
import type { Steps } from '../selection/edging/plane';
import type { Laying, PaintedTile } from '../selection/edging/strokes';
import { breath } from './breath';
import { createCanvas } from './canvas';
import { holdElsewhere } from './memory-budget';
import type {
  AreaDraw,
  AreaModifyJob,
  KnownEdge,
  PaintedEdge,
} from './protocol';

/*
 * Worker only. The edge of a selection refined (`selection/edging`) at the
 * picture's full size: its pixels read a square at a time where the edge
 * is, a breath taken between the pieces so whatever else is asked of the
 * worker is answered meanwhile, and left where it is once it isn't wanted.
 * What was worked out is kept for the next time by what it was made of: a
 * value dragged, a stroke added.
 */

/** An edge as the worker takes it. */
export type EdgeJob = Extract<AreaModifyJob, { kind: 'edge' }>;

/** A long piece of work, and room after it for what waits: at least this often, in ms. */
const PIECE_MS = 12;

/** Takes the steps, with a breath whenever they took a while; `live` says whether they are still wanted. */
export async function taken<Result>(
  steps: Steps<Result>,
  live: () => boolean = () => true,
): Promise<Result> {
  let since = performance.now();
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    if (performance.now() - since < PIECE_MS) continue;
    await breath();
    if (!live()) throw new Error('Something else is wanted by now.');
    since = performance.now();
  }
}

/** Reads a picture's straight RGBA a box at a time, on a canvas no larger than the largest. */
export function boxReader(
  picture: ImageBitmap,
  { width, height }: Size = picture,
) {
  let canvas: OffscreenCanvasRenderingContext2D | null = null;
  return (box: PixelBox) => {
    if (
      !canvas ||
      canvas.canvas.width < box.width ||
      canvas.canvas.height < box.height
    ) {
      [, canvas] = createCanvas(box.width, box.height);
    }
    canvas.globalCompositeOperation = 'copy';
    canvas.drawImage(picture, -box.x, -box.y, width, height);
    return canvas.getImageData(0, 0, box.width, box.height).data;
  };
}

/**
 * Where a picture lies in the one its edge was first refined on: a crop took
 * off what was left of it and over it.
 */
export function laidAt(
  { corner }: Pick<EdgeJob, 'corner'>,
  { width, height }: Size,
): Laying {
  const off = (share: number, side: number) =>
    Math.max(0, -Math.round(share * side));
  return corner
    ? { x: off(corner.x, width), y: off(corner.y, height) }
    : { x: 0, y: 0 };
}

/** Reads a picture where it is laid. */
export const laidReader = (picture: ImageBitmap, size: Size, at: Laying) =>
  onlyIn(boxReader(picture, size), { ...at, ...size });

type Kept = { name: string; work: EdgeWork };

/** Two: the one on the screen, and one more (another photo's, what is proposed). */
const KEPT = 2;

/** Edges worked on, by what they were made of; one is worked on at a time. */
class Edges {
  private kept: Kept[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  /**
   * Runs `use` on the work on the mask called `name`, made the first time.
   * One after another: two of the same would work the same out twice.
   */
  async on<T>(
    name: string,
    make: () => Promise<EdgeWork>,
    use: (work: EdgeWork) => Promise<T>,
  ): Promise<T> {
    const turn = this.queue.then(async () => {
      let found = this.kept.find((each) => each.name === name);
      found ??= { name, work: await make() };
      const own = found;
      this.kept = [
        own,
        ...this.kept.filter((each) => each !== own).slice(0, KEPT - 1),
      ];
      try {
        return await use(own.work);
      } finally {
        this.tell();
      }
    });
    this.queue = turn.catch(() => undefined);
    return turn;
  }

  /** Bytes they take. */
  get bytes(): number {
    let bytes = 0;
    for (const { work } of this.kept) bytes += work.bytes;
    return bytes;
  }

  /** What they take, all of it to be had back: it is worked out again. */
  private tell() {
    const { bytes } = this;
    holdElsewhere('edges', { bytes, idle: bytes }, () => {
      this.kept = [];
      this.tell();
    });
  }
}

export const edges = new Edges();

/** The mask an edge is refined on, by name: its shapes, and the corner it is laid from. */
export const edgeName = (
  { parts, modify }: AreaDraw,
  { corner }: Pick<EdgeJob, 'corner'>,
  picture: string,
) => `${picture} ${stableStringify([parts, modify, corner])}`;

/** The picture an edge is found again in, by name. */
export const lookName = ({ jobs, under, clip, own }: EdgeJob, picture = '') =>
  `${picture} ${stableStringify([jobs, under, clip, own])}`;

/** A copy of what a work holds of its first mask and its strokes, but for what is `known`: to be handed over. */
export function paintedOf(
  work: EdgeWork,
  name: string,
  known?: KnownEdge,
): Omit<PaintedEdge, keyof Size> {
  const tiles = new Map<number, PaintedTile>();
  const names = new Map<number, number>();
  const same = known?.name === name;
  for (const [number, tile] of work.painted ?? []) {
    names.set(number, tile.name);
    if (same && known.tiles.get(number) === tile.name) continue;
    const { held, over, back, times } = tile;
    tiles.set(number, {
      held: held.slice(),
      over: over.slice(),
      back: back.slice(),
      times: times.slice(),
    });
  }
  return {
    name,
    at: work.at,
    first: same ? null : new Uint8Array(work.first),
    laid: work.laid,
    tiles,
    names,
  };
}

export const newEdgeWork = (
  size: Size,
  first: Uint8Array | Uint8ClampedArray,
  job: Pick<EdgeJob, 'corner'> = {},
) => {
  const at = laidAt(job, size);
  return new EdgeWork(
    size,
    first,
    new PixelBlocks(laidSize(size, at), () => {
      throw new Error('This edge is not looking at a picture.');
    }),
    at,
  );
};
