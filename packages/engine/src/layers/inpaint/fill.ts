import type { Size } from '../../core/types';
import { type Asker, digestOf, lookingAt } from '../../render/answering';
import { breath, taken } from '../../render/breath';
import { createCanvas } from '../../render/canvas';
import { canvasOf } from '../../render/retouch';
import { type FillOptions, inpaintSteps } from '../../retouch/patch-match';
import { clipBox, type PixelBox, type Pixels } from '../../retouch/pixels';
import type { RenderContext } from '../define';
import { maskSaid } from '../mask';
import { layerReads } from '../refs';
import { modelFill, REMOVING } from './model-fill';
import type { FillPart } from './parts';

/*
 * Worker only. Holes in the picture filled one after another, each from the
 * picture with those before it filled: by the erase model, or from the
 * texture round them. What Content-Aware Fill and Remove do, and what a
 * thing moved away leaves (`patch`).
 */

/** What says which holes these are: the layer they are of, its mask, and what of its values changes them. */
export type Holes = {
  kind: string;
  props: Readonly<Record<string, unknown>>;
  /** More that makes them these holes. */
  more?: readonly unknown[];
};

/** Which holes these are, as the document says them (the layer's mask, and what it is filled from), and who asks, of what. */
async function askingFor(
  { kind, props, more = [] }: Holes,
  { asker, under }: RenderContext,
): Promise<{ holes: string; asker: Asker | undefined }> {
  const holes = await digestOf([maskSaid(props), props.sample, ...more]);
  const reads = layerReads({ id: '', kind, props: { ...props } });
  const through = props.sample === 'all' && !!under;
  const look = asker?.look;
  if (look?.saw !== 'under' || (!through && !reads.length)) {
    return { holes, asker };
  }
  return {
    holes,
    asker: lookingAt(asker, {
      ...look,
      ...(through ? { through } : {}),
      ...(reads.length ? { with: reads } : {}),
    }),
  };
}

export const FILLING = 'Filling the area…';

/** Answers whoever waits on the worker, and goes on only while the fill is wanted. */
export async function rest({ check }: RenderContext) {
  await breath();
  check();
}

/** Longer than this, how much is left can be told by how long it took so far, in ms. */
const TOLD_AFTER = 2000;

/** Tells how much of a fill is done (0–1), each percent once, and how long is left. */
export function percentOf({ progress }: RenderContext, message: string) {
  const since = performance.now();
  let last = 0;
  return (done: number) => {
    const percent = Math.floor(done * 100);
    if (percent <= last) return;
    last = percent;
    const took = performance.now() - since;
    const left =
      took > TOLD_AFTER ? (took * (1 - done)) / done / 1000 : undefined;
    progress(percent, 100, left, message);
  };
}

/** A hole filled from the texture round it, a moment at a time: it stops once it isn't wanted any more. `told` hears how much of it is done. */
export const fromAround = (
  picture: Pixels,
  hole: Uint8Array,
  options: FillOptions,
  context: RenderContext,
  told: (done: number) => void,
): Promise<Pixels> =>
  taken(
    // The smaller copy comes at once; the photo itself takes a while.
    inpaintSteps(picture, hole, options, context.scale < 1 ? undefined : told),
    () => {
      context.check();
      return true;
    },
  );

/** Which pixels of an area the parts before it filled (1); nothing when none did. */
function madeIn(
  area: PixelBox,
  before: readonly FillPart[],
): Uint8Array | undefined {
  const made = new Uint8Array(area.width * area.height);
  let any = false;
  for (const { area: from, own } of before) {
    const both = clipBox(
      { ...from, x: from.x - area.x, y: from.y - area.y },
      area.width,
      area.height,
    );
    if (!both) continue;
    any = true;
    for (let y = both.y; y < both.y + both.height; y++) {
      const row = (y + area.y - from.y) * from.width + area.x - from.x;
      for (let x = both.x; x < both.x + both.width; x++) {
        if (own[row + x]) made[y * area.width + x] = 1;
      }
    }
  }
  return any ? made : undefined;
}

/**
 * Fills `parts` of a `size` picture (`source`), one after another: each is
 * told to `lay` as it is done, its pixels clear but for what it filled, and
 * where it goes.
 */
export async function fillHoles(
  source: CanvasImageSource,
  parts: readonly FillPart[],
  { width, height }: Size,
  {
    fill,
    seed,
    texture,
    holes,
  }: {
    fill: string;
    seed: number;
    /** How much of the photo's own texture goes over what a model draws, 0–1. */
    texture: number;
    holes: Holes;
  },
  context: RenderContext,
  lay: (piece: OffscreenCanvas, x: number, y: number) => void,
): Promise<void> {
  const byModel = fill === 'model';
  // Where each fill reads from: the picture with the fills before it.
  const [work, workContext] =
    parts.length > 1 ? createCanvas(width, height) : [null, null];
  workContext?.drawImage(source, 0, 0);
  const asked = byModel ? await askingFor(holes, context) : null;
  const far = percentOf(context, FILLING);
  /** How many of the holes the model has drawn, once it has to draw one. */
  let told = false;
  const tells = (done: number, message = REMOVING) => {
    told = true;
    context.progress(done, parts.length, undefined, message);
  };
  for (const [index, { area, own, hole, avoid }] of parts.entries()) {
    if (index) await rest(context);
    const [crop, cropContext] = createCanvas(area.width, area.height);
    cropContext.drawImage(work ?? source, -area.x, -area.y);
    const picture = cropContext.getImageData(0, 0, area.width, area.height);
    const cropped = {
      width: area.width,
      height: area.height,
      data: picture.data,
    };
    const filled = asked
      ? await modelFill(
          cropped,
          hole ?? own,
          // It can be stopped while the model loads, too.
          (message) => tells(index, message),
          {
            // The holes before it are drawn in by then.
            ask: `${asked.holes} ${index + 1}/${parts.length}`,
            on: { width, height },
            asker: asked.asker,
            texture,
            made: texture ? madeIn(area, parts.slice(0, index)) : undefined,
            check: context.check,
          },
        )
      : await fromAround(cropped, own, { seed, avoid }, context, (done) =>
          far((index + done) / parts.length),
        );
    // Only the fill: the rest stays clear, over the photo as it is.
    for (let i = 0; i < own.length; i++) {
      if (!own[i]) filled.data[i * 4 + 3] = 0;
    }
    crop.width = 0;
    const piece = canvasOf(filled);
    lay(piece, area.x, area.y);
    workContext?.drawImage(piece, area.x, area.y);
    if (told) tells(index + 1);
  }
  if (work) work.width = 0;
}
