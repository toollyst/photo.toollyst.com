import type { Size } from '../../core/types';
import { breath, taken } from '../../render/breath';
import { createCanvas } from '../../render/canvas';
import {
  type Asker,
  answered,
  digestOf,
  lookingAt,
  NOT_KEPT,
} from '../../render/models/answering';
import { hex, pictureKept } from '../../render/models/model-pictures';
import { canvasOf } from '../../render/strokes/retouch';
import { NO_PHOTO } from '../../retouch/from-photos';
import { type FillOptions, inpaintSteps } from '../../retouch/patch-match';
import {
  clipBox,
  type LevelPixels,
  type PixelBox,
  type Pixels,
} from '../../retouch/pixels';
import { withoutReflection } from '../../retouch/reflection';
import { smoothFill } from '../../retouch/smooth-fill';
import type { RenderContext } from '../define';
import { maskSaid } from '../mask';
import { layerReads } from '../refs';
import { modelFill, REMOVING } from './model-fill';
import type { FillPart } from './parts';
import { photoFill, type ReadPicture } from './photo-fill';

/*
 * Worker only. Holes in the picture filled one after another, each from the
 * picture with those before it filled: by the erase model, from the
 * texture round them, or smoothly from their edges. What Content-Aware Fill and Remove do, and what a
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
const fromAround = (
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

/** A fill that took longer than this, in ms, is kept as a model's answer is: the photo opened again doesn't wait for it. */
const KEPT_AFTER = 1000;
/** A change to how a hole is filled from around it is another version: those kept stay as they are. */
const VERSION = '1';

/** What else of its layer's values says what a hole is filled from. */
const ROUND_IT = ['pieces', 'around', 'sampling', 'samplingStrokes'];

/** Which hole is filled, for whoever asks: `holes` are all of them, on a photo (or its copy) `on` big. */
export type Filling = { holes: Holes; which?: string; on: Size };

/**
 * `fromAround`, once: a hole that took long to fill is kept with the photo's
 * work, by what is round it. Only the hole's own pixels are the fill's.
 */
export async function filledFromAround(
  picture: Pixels,
  hole: Uint8Array,
  options: FillOptions,
  context: RenderContext,
  told: (done: number) => void,
  { holes: which, which: one = '', on }: Filling,
): Promise<Pixels> {
  const { width, height } = picture;
  const { holes, asker } = await askingFor(
    {
      ...which,
      more: [
        ...(which.more ?? []),
        options.seed,
        ...ROUND_IT.map((name) => which.props[name]),
      ],
    },
    context,
  );
  const fill = () => fromAround(picture, hole, options, context, told);
  if (!asker) return fill();
  const { read, keep } = pictureKept({ width, height });
  let made: Pixels | null = null;
  let took = 0;
  const colors = await answered(
    {
      kind: 'fill',
      item: null,
      named: `${VERSION}-${width}x${height}`,
      ask: `${holes} ${one}`,
      on,
      hash: async () => {
        const said = new TextEncoder().encode(JSON.stringify(options.seed));
        const all = [picture.data, hole, options.avoid, said].flatMap((each) =>
          each ? [new Blob([each as Uint8Array<ArrayBuffer>])] : [],
        );
        return hex(
          await crypto.subtle.digest(
            'SHA-256',
            await new Blob(all).arrayBuffer(),
          ),
        );
      },
      missing: '',
    },
    asker,
    {
      read,
      // Of a see-through picture more than its colors would have to be kept.
      keep: (key, value, photo) =>
        took > KEPT_AFTER && value.length ? keep(key, value, photo) : false,
    },
    async () => {
      const since = performance.now();
      made = await fill();
      took = performance.now() - since;
      return took > KEPT_AFTER ? colorsIn(made, hole) : NONE;
    },
  ).catch((error) => {
    // No model is needed for it: a picture looked back at is filled again.
    if (error === NOT_KEPT) return null;
    throw error;
  });
  if (made) return made;
  if (!colors?.length) return fill();
  const data = new Uint8ClampedArray(picture.data);
  for (let i = 0; i < hole.length; i++) {
    if (!hole[i]) continue;
    data[i * 4] = colors[i * 3];
    data[i * 4 + 1] = colors[i * 3 + 1];
    data[i * 4 + 2] = colors[i * 3 + 2];
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

const NONE = new Uint8ClampedArray(0);

/** The filled hole's colors, all else black (it packs to nothing); nothing where a pixel of it is see-through. */
function colorsIn({ data }: Pixels, hole: Uint8Array) {
  const colors = new Uint8ClampedArray(hole.length * 3);
  for (let i = 0; i < hole.length; i++) {
    if (!hole[i]) continue;
    if (data[i * 4 + 3] !== 255) return NONE;
    colors[i * 3] = data[i * 4];
    colors[i * 3 + 1] = data[i * 4 + 1];
    colors[i * 3 + 2] = data[i * 4 + 2];
  }
  return colors;
}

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

/** A picture read by the 8-bit engine, as levels; `from` gives it anew each time, another photo's may be a newer one by then. */
const readable = (
  from: () => CanvasImageSource | null,
  { width, height }: Size,
): ReadPicture => ({
  width,
  height,
  read: async (box, w, h) => {
    const [canvas, drawn] = createCanvas(w, h);
    drawn.imageSmoothingQuality = 'high';
    const picture = from();
    if (!picture) throw new Error(NO_PHOTO);
    drawn.drawImage(picture, box.x, box.y, box.width, box.height, 0, 0, w, h);
    const { data } = drawn.getImageData(0, 0, w, h);
    canvas.width = 0;
    return levelsOf({ width: w, height: h, data });
  },
});

const levelsOf = ({ width, height, data }: Pixels): LevelPixels => ({
  width,
  height,
  data: Float32Array.from(data),
});
const bytesOf = ({ width, height, data }: LevelPixels): Pixels => ({
  width,
  height,
  data: Uint8ClampedArray.from(data),
});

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
    photos = [],
    reduce = 100,
    holes,
  }: {
    fill: string;
    /** The other photos it is filled from, for `fill: 'photo'`. */
    photos?: readonly string[];
    /** How much of a reflection is taken off, in %, for `fill: 'reflection'`. */
    reduce?: number;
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
  const fromPhotos =
    fill === 'photo'
      ? await photoFill(
          readable(() => source, { width, height }),
          photos.flatMap((id) => {
            const photo = context.photo(id);
            return photo ? [readable(() => context.photo(id), photo)] : [];
          }),
          context.check,
        )
      : null;
  const far = percentOf(context, FILLING);
  /** How many of the holes the model has drawn, once it has to draw one. */
  let told = false;
  const tells = (done: number, message = REMOVING) => {
    told = true;
    context.progress(done, parts.length, undefined, message);
  };
  for (const [index, part] of parts.entries()) {
    const { area, own, hole, avoid } = part;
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
      : fromPhotos
        ? bytesOf(await fromPhotos(part, levelsOf(cropped)))
        : fill === 'smooth'
          ? smoothFill(cropped, own, seed)
          : fill === 'reflection'
            ? bytesOf(withoutReflection(levelsOf(cropped), own, reduce / 100))
            : await filledFromAround(
                cropped,
                own,
                { seed, avoid },
                context,
                (done) => far((index + done) / parts.length),
                {
                  holes,
                  which: `${index + 1}/${parts.length}`,
                  on: { width, height },
                },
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
