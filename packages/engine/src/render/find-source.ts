import { stableStringify } from '../core/hash';
import type { Stroke } from '../core/types';
import { cloneStroke } from '../layers/clone/render';
import { dodgeStroke } from '../layers/dodge/render';
import { EDGE } from '../layers/heal/reach';
import { healedHole, healStroke, sourceFor } from '../layers/heal/render';
import { rubStroke } from '../layers/rub/render';
import type { PixelBox, Pixels } from '../retouch/pixels';
import type { PlaneEdges } from '../retouch/plane';
import { onUnder } from './bake';
import { breather } from './breath';
import { keptBriefly } from './briefly';
import { reading } from './cache';
import { createCanvas } from './canvas';
import { drawOnClear } from './pipeline';
import type { SourceAsk, SourceFound } from './protocol';
import { drawnOver } from './screen/drawn-over';
import { type PhotoState, STALE, type Work } from './state';
import { canvasOf, Retouch } from './strokes/retouch';
import { boxesMeet, partsIn, StrokesKept } from './strokes/strokes-kept';

/*
 * Worker only. Where a healing stroke copies from, found as it is painted
 * and kept with it, so what is seen, the photo at full size and the work
 * opened again all use the same place: the smaller copy would often pick
 * another. Looked for at full size, in what is round the stroke alone, with
 * the strokes painted there before drawn over it, those that aren't drawn
 * yet: no run is waited for, but for the picture under what is retouched
 * when that isn't drawn either.
 */

type Part = { box: PixelBox; canvas: OffscreenCanvas };

/** What strokes painted, each on a canvas its own size: a few of them over a large picture. */
class PartRetouch extends Retouch {
  private parts: Part[] = [];
  /** Where it was read since the last stroke began. */
  private reads: PixelBox[] = [];

  constructor(
    private readonly on: ImageBitmap,
    width: number,
    height: number,
  ) {
    const [canvas, context] = createCanvas(1, 1);
    super(on, width, height, { canvas, context });
  }

  override read(box: PixelBox): Pixels {
    this.reads.push(box);
    const [canvas, context] = createCanvas(box.width, box.height);
    context.drawImage(this.on, -box.x, -box.y);
    for (const part of partsIn(this.parts, [box])) {
      context.drawImage(part.canvas, part.box.x - box.x, part.box.y - box.y);
    }
    const { data } = context.getImageData(0, 0, box.width, box.height);
    canvas.width = 0;
    return { width: box.width, height: box.height, data };
  }

  override paint(box: PixelBox, pixels: Pixels, coverage: OffscreenCanvas) {
    const canvas = canvasOf(pixels);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available.');
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(coverage, 0, 0);
    this.parts.push({ box, canvas });
  }

  /** Those it takes something off are others from then on: what is kept stays as it was. */
  override erase(box: PixelBox, coverage: OffscreenCanvas) {
    this.reads.push(box);
    this.parts = this.parts.map((part) => {
      if (!boxesMeet(part.box, box)) return part;
      const { width, height } = part.canvas;
      const [canvas, context] = createCanvas(width, height);
      context.drawImage(part.canvas, 0, 0);
      context.globalCompositeOperation = 'destination-out';
      context.drawImage(coverage, box.x - part.box.x, box.y - part.box.y);
      return { box: part.box, canvas };
    });
  }

  /** Paints a stroke, or what it painted before on just this (`StrokesKept`). */
  async again(
    stroke: string,
    kept: StrokesKept<Part>,
    paint: () => Promise<void> | void,
  ) {
    const before = this.parts;
    let done = kept.find(stroke, before);
    if (done) {
      const { instead, made } = done;
      this.parts = [
        ...before.map((part) => instead.get(part) ?? part),
        ...made,
      ];
      return;
    }
    this.parts = [...before];
    this.reads = [];
    await paint();
    const instead = new Map<Part, Part>();
    for (const [i, part] of before.entries()) {
      if (this.parts[i] !== part) instead.set(part, this.parts[i]);
    }
    done = {
      reads: this.reads,
      saw: partsIn(before, this.reads),
      instead,
      made: this.parts.slice(before.length),
    };
    kept.keep(stroke, done);
  }
}

/** Long enough for a hand that looks for the next spot. */
const KEPT_MS = 60_000;

/** What was painted last: on which picture, and on what layer of its own over it (what that is drawn from) when it is that that is retouched. */
const painted = keptBriefly<{
  picture: ImageBitmap;
  alone: string;
  strokes: StrokesKept<Part>;
}>('strokes', ({ strokes }) => strokes.pixels * 4, KEPT_MS);

const planeOf = (props: Record<string, unknown>): PlaneEdges => ({
  top: props.planeTop as PlaneEdges['top'],
  bottom: props.planeBottom as PlaneEdges['bottom'],
});

/** The strokes painted there before, as their layers draw them. */
async function paintBefore(
  retouch: PartRetouch,
  before: SourceAsk['before'],
  kept: StrokesKept<Part>,
) {
  for (const { kind, props, stroke } of before) {
    await retouch.again(stableStringify([kind, props, stroke]), kept, () => {
      if (kind === 'heal') return healStroke(retouch, stroke, planeOf(props));
      if (kind === 'clone') return cloneStroke(retouch, stroke, planeOf(props));
      if (kind === 'rub') return rubStroke(retouch, stroke);
      dodgeStroke(retouch, stroke, {
        mode: String(props.mode),
        range: String(props.range),
        exposure: Number(props.exposure),
      });
    });
  }
}

/** The best place for a stroke, or the `place`-th best; round to the first again past the last. Null when there is none. */
function placeIn(
  retouch: Retouch,
  stroke: Stroke,
  place: number,
): SourceFound | null {
  const box = retouch.boxOf(stroke, EDGE);
  if (!box) return null;
  const hole = healedHole(retouch.coverage(stroke, box));
  const found: { dx: number; dy: number }[] = [];
  while (found.length < place) {
    const next = sourceFor(retouch, stroke, box, hole, found);
    if (!next) break;
    found.push(next);
  }
  if (!found.length) return null;
  const at = found.length < place ? 0 : place - 1;
  const { dx, dy } = found[at];
  return {
    from: {
      x: stroke.points[0] + dx / retouch.width,
      y: stroke.points[1] + dy / retouch.height,
    },
    found: at + 1,
  };
}

/** Where a healing stroke copies from on a photo, as `ask` says it is; null when no place round it fits. */
export function findSource(
  photo: PhotoState,
  { under, alone, over = [], before, stroke, place }: SourceAsk,
): Promise<SourceFound | null> {
  const live = () => !photo.dropped;
  const work: Work = {
    live,
    rest: breather(),
    status: () => {},
    check: () => {
      if (!live()) throw STALE;
    },
  };
  /** Looks on a picture under some strokes, on what `on` draws over `below` when that is what is retouched. */
  const look = async (
    picture: ImageBitmap,
    left: SourceAsk['before'],
    { below, on }: { below: ImageBitmap; on: string },
  ) => {
    const { width, height } = below;
    const retouch = new PartRetouch(picture, width, height);
    const last = painted.last();
    const strokes =
      last?.picture === below && last.alone === on
        ? last.strokes
        : new StrokesKept<Part>();
    strokes.next();
    await paintBefore(retouch, left, strokes);
    if (left.length) painted.keep({ picture: below, alone: on, strokes });
    return placeIn(retouch, stroke, place);
  };
  const drawn = alone ? null : drawnOver(photo, under, over);
  if (drawn) {
    const { bitmap } = drawn;
    const past = over.slice(drawn.step + 1).map(({ id }) => id);
    const left = before.filter(
      ({ at }) =>
        past.includes(at.step) ||
        (at.step === over[drawn.step].id && at.index >= drawn.strokes),
    );
    return reading([bitmap], () =>
      look(bitmap, left, { below: bitmap, on: '' }),
    );
  }
  return onUnder(photo, under, work, async (below) => {
    if (!alone) return look(below, before, { below, on: '' });
    const layer = await drawOnClear(alone, below, work, 1);
    const on = stableStringify(alone);
    try {
      return await reading([layer], () => look(layer, before, { below, on }));
    } finally {
      layer.close();
    }
  });
}
