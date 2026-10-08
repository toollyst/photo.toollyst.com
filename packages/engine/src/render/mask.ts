import type { Line, Rect, Stroke } from '../core/types';
import { type PathData, tracePath } from '../core/vector-path';
import { cachedSubjectMask, maskCanvas } from '../layers/cutout/segment';
import type { RenderContext } from '../layers/define';
import { blurCanvas } from './blur';
import { createCanvas } from './canvas';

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
  maskPath: PathData;
  maskImage: string;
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
};

const NO_SOURCES: MaskSources = {
  clip: async () => null,
  asset: async () => null,
};

/** Fills a path in 0–1 units of a width × height picture, nonzero. */
export function fillPath(
  context: OffscreenCanvasRenderingContext2D,
  path: PathData,
  width: number,
  height: number,
) {
  const outline = new Path2D();
  tracePath(outline, path, (point) => ({
    x: point.x * width,
    y: point.y * height,
  }));
  context.fill(outline, 'nonzero');
}

/**
 * Draws brush strokes (0–1 points, sizes in % of the short side), in their
 * own color or black, erasing where a stroke erases. A soft stroke's edge
 * fades over up to half its width.
 */
export function paintStrokes(
  context: OffscreenCanvasRenderingContext2D,
  strokes: Stroke[],
  width: number,
  height: number,
) {
  const side = Math.min(width, height);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of strokes) {
    const size = (stroke.size / 100) * side;
    context.fillStyle = stroke.color ?? '#000';
    context.strokeStyle = stroke.color ?? '#000';
    context.filter = stroke.soft
      ? `blur(${((size / 2) * stroke.soft) / 100 / 2}px)`
      : 'none';
    context.globalCompositeOperation = stroke.erase
      ? 'destination-out'
      : 'source-over';
    const { points } = stroke;
    if (points.length === 2) {
      context.beginPath();
      context.arc(
        points[0] * width,
        points[1] * height,
        size / 2,
        0,
        Math.PI * 2,
      );
      context.fill();
      continue;
    }
    context.lineWidth = size;
    context.beginPath();
    context.moveTo(points[0] * width, points[1] * height);
    for (let i = 2; i < points.length; i += 2) {
      context.lineTo(points[i] * width, points[i + 1] * height);
    }
    context.stroke();
  }
  context.globalCompositeOperation = 'source-over';
  context.filter = 'none';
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
  let [canvas, context] = createCanvas(width, height);

  switch (values.mask) {
    case 'rect':
    case 'ellipse':
      fillBox(context, values.mask, values.maskArea, width, height);
      break;
    case 'linear': {
      const { x1, y1, x2, y2 } = values.maskLine;
      const gradient = context.createLinearGradient(
        x1 * width,
        y1 * height,
        x2 * width,
        y2 * height,
      );
      gradient.addColorStop(0, 'rgb(0 0 0 / 1)');
      gradient.addColorStop(1, 'rgb(0 0 0 / 0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
      break;
    }
    case 'subject':
    case 'background': {
      const mask = await cachedSubjectMask(input, status);
      canvas = maskCanvas(mask, width, height);
      const own = canvas.getContext('2d');
      if (!own) throw new Error('Canvas is not available.');
      context = own;
      if (values.mask === 'background') invert(context);
      break;
    }
    case 'brush':
      paintStrokes(context, values.maskStrokes, width, height);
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
      break;
  }

  // A gradient is soft already; the others get the soft edge asked for.
  return softenAndInvert(
    canvas,
    values.mask === 'linear' ? 0 : values.maskFeather,
    values.maskInvert,
  );
}

/**
 * Fills a box (0–1 units of a width × height picture) or the ellipse in it,
 * in black: rect and ellipse masks and area shapes.
 */
export function fillBox(
  context: OffscreenCanvasRenderingContext2D,
  kind: 'rect' | 'ellipse',
  box: Rect,
  width: number,
  height: number,
) {
  const { x, y, width: w, height: h } = box;
  context.fillStyle = '#000';
  context.beginPath();
  if (kind === 'ellipse') {
    context.ellipse(
      (x + w / 2) * width,
      (y + h / 2) * height,
      (w / 2) * width,
      (h / 2) * height,
      0,
      0,
      Math.PI * 2,
    );
  } else {
    context.rect(x * width, y * height, w * width, h * height);
  }
  context.fill();
}

/**
 * A drawn mask's soft edge (`feather`, % of the short side, 0 for none) and
 * inversion, as layer masks and area selections both take them: the canvas
 * to use from then on.
 */
export function softenAndInvert(
  canvas: OffscreenCanvas,
  feather: number,
  inverted: boolean,
): OffscreenCanvas {
  let out = canvas;
  if (feather > 0) {
    const sigma = (Math.min(canvas.width, canvas.height) * feather) / 200;
    out = blurCanvas(canvas, sigma);
  }
  const context = out.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  if (inverted) invert(context);
  return out;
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

/** Turns clear into opaque and opaque into clear. */
export function invert(context: OffscreenCanvasRenderingContext2D) {
  context.save();
  context.globalCompositeOperation = 'xor';
  context.fillStyle = '#000';
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  context.restore();
}
