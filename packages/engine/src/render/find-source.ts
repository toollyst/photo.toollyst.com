import type { Stroke } from '../core/types';
import { cloneStroke } from '../layers/clone/render';
import { dodgeStroke } from '../layers/dodge/render';
import { EDGE } from '../layers/heal/reach';
import { healedHole, healStroke, sourceFor } from '../layers/heal/render';
import type { PixelBox, Pixels } from '../retouch/pixels';
import type { PlaneEdges } from '../retouch/plane';
import { onUnder } from './bake';
import { breather } from './breath';
import { reading } from './cache';
import { createCanvas } from './canvas';
import { drawOnClear } from './pipeline';
import type { SourceAsk, SourceFound } from './protocol';
import { canvasOf, Retouch } from './retouch';
import { type PhotoState, STALE, type Work } from './state';

/*
 * Worker only. Where a healing stroke copies from, found as it is painted
 * and kept with it, so what is seen, the photo at full size and the work
 * opened again all use the same place: the smaller copy would often pick
 * another. Looked for at full size, in what is round the stroke alone, with
 * the strokes painted there before drawn over it: no run is waited for, but
 * for the picture under what is retouched when it isn't drawn yet.
 */

/** What strokes painted, each on a canvas its own size: a few of them over a large picture. */
class PartRetouch extends Retouch {
  private readonly parts: { box: PixelBox; canvas: OffscreenCanvas }[] = [];

  constructor(
    private readonly on: ImageBitmap,
    width: number,
    height: number,
  ) {
    const [canvas, context] = createCanvas(1, 1);
    super(on, width, height, { canvas, context });
  }

  override read(box: PixelBox): Pixels {
    const [canvas, context] = createCanvas(box.width, box.height);
    context.drawImage(this.on, -box.x, -box.y);
    for (const part of this.parts) {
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

  override erase(box: PixelBox, coverage: OffscreenCanvas) {
    for (const part of this.parts) {
      const context = part.canvas.getContext('2d');
      if (!context) continue;
      context.globalCompositeOperation = 'destination-out';
      context.drawImage(coverage, box.x - part.box.x, box.y - part.box.y);
      context.globalCompositeOperation = 'source-over';
    }
  }
}

const planeOf = (props: Record<string, unknown>): PlaneEdges => ({
  top: props.planeTop as PlaneEdges['top'],
  bottom: props.planeBottom as PlaneEdges['bottom'],
});

/** The strokes painted there before, as their layers draw them. */
async function paintBefore(retouch: Retouch, before: SourceAsk['before']) {
  for (const { kind, props, stroke } of before) {
    if (kind === 'heal') await healStroke(retouch, stroke, planeOf(props));
    else if (kind === 'clone') {
      await cloneStroke(retouch, stroke, planeOf(props));
    } else {
      dodgeStroke(retouch, stroke, {
        mode: String(props.mode),
        range: String(props.range),
        exposure: Number(props.exposure),
      });
    }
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
  { under, alone, before, stroke, place }: SourceAsk,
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
  return onUnder(photo, under, work, async (below) => {
    const { width, height } = below;
    const look = async (picture: ImageBitmap) => {
      const retouch = new PartRetouch(picture, width, height);
      await paintBefore(retouch, before);
      return placeIn(retouch, stroke, place);
    };
    if (!alone) return look(below);
    const layer = await drawOnClear(alone, below, work, 1);
    try {
      return await reading([layer], () => look(layer));
    } finally {
      layer.close();
    }
  });
}
