import type { Area } from '../core/area';
import type { Line, Rect, Stroke } from '../core/types';
import type { PathData } from '../core/vector-path';
import { cachedSubjectMask, maskCanvas } from '../layers/cutout/segment';
import type { RenderContext } from '../layers/define';
import { areaCanvas, liveAreaDraw } from './area';
import { lazyPixels, paintMaskStrokes } from './auto-mask';
import { createCanvas } from './canvas';
import {
  fillBox,
  fillLinear,
  fillPath,
  invert,
  softenAndInvert,
} from './mask-shapes';
import type { AreaDraw } from './protocol';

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
};

/**
 * What masks that read something else draw from: a clipping mask the layer
 * it clips by (drawn alone, the input's size, the caller's to close), a
 * pixel mask an asset. Null when it is missing: the layer then shows.
 */
export type MaskSources = {
  clip(id: string): Promise<ImageBitmap | null>;
  asset(id: string): Promise<ImageBitmap | null>;
  /**
   * What a live area or a subject mask looks at when the layer is drawn
   * alone on a clear picture (a clip): not the clear picture, but the one
   * the layer using it sees. The layer's own input otherwise.
   */
  seen?: ImageBitmap;
  /**
   * What a layer that draws something drew, alone: brush-mask strokes with
   * an auto mask compare its colors (a Background Eraser on it). Left out,
   * they compare what the layer changes.
   */
  own?: ImageBitmap;
};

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
export async function maskOf(
  values: MaskValues,
  input: ImageBitmap,
  status: RenderContext['status'],
  sources: MaskSources = NO_SOURCES,
): Promise<OffscreenCanvas | null> {
  if (values.mask === 'none') return null;
  const { width, height } = input;
  // What the mask draws from, when it reads something else.
  let from: ImageBitmap | null = null;
  if (values.mask === 'layer') {
    from = values.maskLayer ? await sources.clip(values.maskLayer) : null;
    if (!from) return null;
  }
  if (values.mask === 'pixels') {
    const pixels = values.maskImage
      ? await sources.asset(values.maskImage)
      : null;
    if (!pixels) return null;
    from = pixels;
  }
  // A live area: drawn over the layer's own input, as Lightroom's masks.
  const live =
    values.mask === 'area' && values.maskSelection
      ? liveAreaDraw(values.maskSelection)
      : null;
  if (values.mask === 'area' && !live) return null;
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
      const mask = await cachedSubjectMask(sources.seen ?? input, status);
      canvas = maskCanvas(mask, width, height);
      const own = canvas.getContext('2d');
      if (!own) throw new Error('Canvas is not available.');
      context = own;
      if (values.mask === 'background') invert(context);
      break;
    }
    case 'area':
      canvas = await areaCanvas(live as AreaDraw, sources.seen ?? input, {
        layer: async () => null,
        under: (_jobs, use) => use(sources.seen ?? input),
        status,
      });
      break;
    case 'brush':
      paintMaskStrokes(
        context,
        values.maskStrokes,
        width,
        height,
        lazyPixels(sources.own ?? sources.seen ?? input),
      );
      break;
    case 'path':
      context.fillStyle = '#000';
      fillPath(context, values.maskPath, width, height);
      break;
    case 'layer':
    case 'pixels':
      context.drawImage(from as ImageBitmap, 0, 0, width, height);
      // A clip is drawn for this mask alone; an asset's pixels are kept.
      if (values.mask === 'layer') from?.close();
      if (values.mask === 'layer' && values.maskLuminance) {
        const pixels = context.getImageData(0, 0, width, height);
        luminanceAsAlpha(pixels.data);
        context.putImageData(pixels, 0, 0);
      }
      break;
  }

  // A gradient is soft already; the others get the soft edge asked for.
  return softenAndInvert(
    canvas,
    values.mask === 'linear' ? 0 : values.maskFeather,
    values.maskInvert,
  );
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
