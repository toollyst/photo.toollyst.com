import type { Area } from '../../core/area/area';
import type { PathData } from '../../core/path/vector-path';
import type { Line, Rect, Stroke } from '../../core/types';
import {
  cachedSubjectMask,
  maskCanvas,
  type SubjectMask,
} from '../../layers/cutout/segment';
import type { RenderContext } from '../../layers/define';
import type { Within } from '../blur';
import { letGoOf } from '../cache';
import { createCanvas } from '../canvas';
import type { Asker } from '../models/answering';
import {
  paintMaskStrokes,
  pixelsSeen,
  strokesSeeing,
} from '../models/auto-mask';
import type { AreaDraw } from '../protocol';
import { pictureKey, strokeKeys } from '../strokes/stroke-cache';
import { keepCanvas, resumedCanvas } from '../strokes/stroke-canvas';
import {
  areaCanvas,
  askedAgain,
  keysOfFound,
  keysOfKept,
  liveAreaDraw,
} from './area';
import {
  fillBox,
  fillLinear,
  fillPath,
  invert,
  softenAndInvert,
} from './mask-shapes';

/*
 * Worker only. A layer's mask as the alpha of a canvas the size of its input:
 * opaque where the layer shows, clear where it doesn't.
 */

export type MaskValues = {
  mask: string;
  maskArea: Rect;
  maskLine: Line;
  maskStrokes: Stroke[];
  maskLayer: string;
  maskLuminance?: boolean;
  maskPath: PathData;
  maskImage: string;
  maskSelection: Area | null;
  maskFeather: number;
  maskInvert: boolean;
  /** % of what it hides; all when left out. */
  maskDensity?: number;
};

/**
 * What masks that read something else draw from: a clipping mask the layer
 * it clips by (drawn alone, the input's size, the caller's to close), a
 * pixel mask an asset. Null when it is missing: the step then fails.
 */
export type MaskSources = {
  clip(id: string): Promise<ImageBitmap | null>;
  /** The same, drawn so many times larger: what it draws is all its own (`pictureArt`). */
  larger?(id: string, by: number): Promise<ImageBitmap | null>;
  asset(id: string): Promise<ImageBitmap | null>;
  /**
   * What a live area or a subject mask looks at when the layer is drawn
   * alone on a clear picture (a clip): not the clear picture, but the one
   * the layer using it sees. The layer's own input otherwise.
   */
  seen?: ImageBitmap;
  /**
   * What a layer that draws something drew, alone: brush-mask strokes with
   * an auto mask compare its colors (a Background Eraser on it), and a live
   * area's shapes sampled from the layer itself (`self`) look at it. Left
   * out, they look at what the layer changes.
   */
  own?: ImageBitmap;
  /** On a layer, what is under that: the layer's input is its own then, without it. */
  below?: ImageBitmap | null;
  /** The masked layer's step id: what a live area's shapes name when they look at `own`. */
  self?: string;
  /**
   * The subject model's answer for the layer's input, when the caller
   * keeps it without its pixels (the GPU engine, by its picture:
   * `subjectMaskOf`); `seen` or `pixels()` is looked at otherwise.
   */
  subject?: () => Promise<SubjectMask>;
};

/**
 * A mask that reads something it cannot find is the step's error, never a
 * mask that shows the layer everywhere (`gpuMaskOf` says the same).
 */
export const MISSING_LAYER = 'The layer this mask clips by is missing.';
export const MISSING_PIXELS = 'This mask’s pixels are missing.';
export const MISSING_AREA = 'This mask’s area is missing.';

/** What is under the picture a mask is on; nothing where another stands for that. */
const belowOf = ({ seen, below }: MaskSources) => (seen ? null : below);

const NO_SOURCES: MaskSources = {
  clip: async () => null,
  asset: async () => null,
};

/**
 * RGBA pixels as an opacity mask: each one's alpha its brightness (as
 * Photoshop makes gray: 0.299, 0.587, 0.114) times its own alpha, so what
 * is not drawn hides too. Pure.
 */
export function luminanceAsAlpha(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    const light = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    data[i + 3] = (light * data[i + 3]) / 255;
  }
}

/** `null` when the layer shows everywhere. */
export const maskOf = async (
  ...asked: Parameters<typeof maskWithin>
): Promise<OffscreenCanvas | null> =>
  (await maskWithin(...asked))?.canvas ?? null;

/** `maskOf`, and the box past which nothing shows, as far as that is known. */
export async function maskWithin(
  values: MaskValues,
  input: ImageBitmap,
  status: RenderContext['status'],
  sources: MaskSources = NO_SOURCES,
  asker?: Asker,
): Promise<Within | null> {
  const shape = await maskShape(
    values,
    input,
    async () => input,
    status,
    sources,
    asker,
  );
  if (!shape) return null;
  // A gradient is soft already; the others get the soft edge asked for.
  return softenAndInvert(
    shape,
    values.mask === 'linear' ? 0 : values.maskFeather,
    values.maskInvert,
    values.maskDensity,
  );
}

/**
 * The mask as drawn, before its soft edge and inversion (`maskOf` adds
 * them; the GPU engine's `gpuMaskOf` adds them in floats): `size` big,
 * `null` when the layer shows everywhere. What a subject, an area or a
 * brush's auto mask looks at is `sources.seen` when given, `pixels()`
 * otherwise (or what the layer drew, `sources.own`, for a brush's auto
 * mask and an area's shapes sampled from the layer).
 */
export async function maskShape(
  values: MaskValues,
  size: { width: number; height: number },
  pixels: () => Promise<ImageBitmap>,
  status: RenderContext['status'],
  sources: MaskSources = NO_SOURCES,
  /** Who a model is asked for of what the mask looks at, and what of (`answering.ts`). */
  asker?: Asker,
): Promise<OffscreenCanvas | null> {
  if (values.mask === 'none') return null;
  const { width, height } = size;
  // What the mask draws from, when it reads something else.
  let from: ImageBitmap | null = null;
  if (values.mask === 'layer') {
    from = values.maskLayer ? await sources.clip(values.maskLayer) : null;
    if (!from) throw new Error(MISSING_LAYER);
  }
  if (values.mask === 'pixels') {
    const pixels = values.maskImage
      ? await sources.asset(values.maskImage)
      : null;
    if (!pixels) throw new Error(MISSING_PIXELS);
    from = pixels;
  }
  // A live area: drawn over the layer's own input, as Lightroom's masks,
  // its shapes sampled from the layer looking at what the layer draws, and
  // other layers drawn alone (`sources.clip`). One without shapes is an
  // error, never a mask that shows the layer everywhere.
  const live =
    values.mask === 'area' && values.maskSelection
      ? liveAreaDraw(values.maskSelection, sources.self)
      : null;
  if (values.mask === 'area' && !live) throw new Error(MISSING_AREA);
  let [canvas, context] = createCanvas(width, height);

  switch (values.mask) {
    case 'rect':
    case 'ellipse':
      fillBox(context, values.mask, values.maskArea, width, height);
      break;
    case 'linear':
      fillLinear(context, values.maskLine, width, height);
      break;
    case 'subject':
    case 'background': {
      const mask = sources.subject
        ? await sources.subject()
        : await cachedSubjectMask(
            sources.seen ?? (await pixels()),
            status,
            asker,
          );
      canvas = maskCanvas(mask, width, height);
      const own = canvas.getContext('2d');
      if (!own) throw new Error('Canvas is not available.');
      context = own;
      if (values.mask === 'background') invert(context);
      break;
    }
    case 'area': {
      // One that looks at nothing on the picture is the same at every move
      // of a slider: drawn once, and kept.
      const keys = keysOfKept(live as AreaDraw, size);
      const start = keys && resumedCanvas<null>(keys, width, height);
      if (start?.done) {
        canvas = start.canvas;
        break;
      }
      const seen = sources.seen ?? (await pixels());
      const found = keysOfFound(live as AreaDraw, seen);
      const again = found && resumedCanvas<null>(found, width, height);
      if (again?.done) {
        await askedAgain(live as AreaDraw, seen, { status, asker });
        canvas = again.canvas;
        break;
      }
      canvas = await areaCanvas(live as AreaDraw, seen, {
        layer: async () => null,
        under: (_jobs, use) => use(seen),
        own: sources.own,
        below: belowOf(sources),
        clip: sources.clip,
        asker,
        status,
      });
      const own = keys ?? found;
      if (own) await keepCanvas(own, null, canvas, null);
      break;
    }
    case 'brush': {
      // Painted stroke by stroke over what the strokes before painted; an
      // auto mask's stroke reads the picture too.
      const picture = sources.seen ?? (await pixels());
      const strokes = values.maskStrokes;
      const see = { own: sources.own, below: belowOf(sources) };
      canvas = await strokesSeeing(strokes, picture, see, async (seen) => {
        const keys = strokeKeys(`mask ${width}x${height}`, strokes, (index) =>
          strokes[index].autoMask !== undefined
            ? pictureKey(seen(strokes[index]))
            : '',
        );
        const start = resumedCanvas<null>(keys, width, height);
        paintMaskStrokes(
          start.context,
          strokes.slice(start.done),
          width,
          height,
          pixelsSeen(seen),
        );
        await keepCanvas(keys, start.from, start.canvas, null);
        return start.canvas;
      });
      break;
    }
    case 'path':
      context.fillStyle = '#000';
      fillPath(context, values.maskPath, width, height);
      break;
    case 'layer':
    case 'pixels':
      context.drawImage(from as ImageBitmap, 0, 0, width, height);
      // A clip is drawn for this mask alone; an asset's pixels are kept.
      if (values.mask === 'layer' && from) letGoOf(from);
      if (values.mask === 'layer' && values.maskLuminance) {
        const pixels = context.getImageData(0, 0, width, height);
        luminanceAsAlpha(pixels.data);
        context.putImageData(pixels, 0, 0);
      }
      break;
  }
  return canvas;
}

/** Pixels with only what is inside the mask kept, as new pixels. */
export function keepInside(
  bitmap: ImageBitmap,
  mask: OffscreenCanvas,
): ImageBitmap {
  const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
  context.drawImage(bitmap, 0, 0);
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(mask, 0, 0, bitmap.width, bitmap.height);
  return canvas.transferToImageBitmap();
}
