import { cachedSubjectMask, maskCanvas } from '../layers/cutout/segment';
import type { RenderContext } from '../layers/define';
import { blurCanvas } from './blur';
import { createCanvas } from './canvas';
import { fillPath, invert } from './mask';
import type { AreaDraw, AreaShapeJob, SampledJob, StepJob } from './protocol';
import { selectColor } from './select-color';

/*
 * Worker only. An area selection drawn as a mask over its picture: each
 * shape on a canvas of its own, folded in order (add over, subtract out,
 * intersect in), then softened and inverted as masks are.
 */

const FOLD: Record<string, GlobalCompositeOperation> = {
  add: 'source-over',
  subtract: 'destination-out',
  intersect: 'destination-in',
};

export type AreaSources = {
  /** Steps drawn alone on a clear picture the size of `picture`; the caller's to close. */
  layer(jobs: StepJob[]): Promise<ImageBitmap | null>;
  /** The result of the photo's first steps, read while `use` runs. */
  under<T>(
    jobs: StepJob[],
    use: (pixels: ImageBitmap) => Promise<T>,
  ): Promise<T>;
  status: RenderContext['status'];
};

/** Runs `use` on what Subject or Color looks at (`SampledJob`). */
async function sampled<T>(
  shape: SampledJob,
  picture: ImageBitmap,
  sources: AreaSources,
  use: (pixels: ImageBitmap) => Promise<T>,
): Promise<T> {
  if (shape.under) return sources.under(shape.under, use);
  const alone = shape.jobs ? await sources.layer(shape.jobs) : null;
  try {
    return await use(alone ?? picture);
  } finally {
    alone?.close();
  }
}

/** One shape, opaque where it is, on a canvas the picture's size. */
async function shapeCanvas(
  shape: AreaShapeJob,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<OffscreenCanvas> {
  const { width, height } = picture;
  const [canvas, context] = createCanvas(width, height);
  context.fillStyle = '#000';
  switch (shape.kind) {
    case 'rect':
    case 'ellipse': {
      const { x, y, width: w, height: h } = shape.rect;
      context.beginPath();
      if (shape.kind === 'ellipse') {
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
      return canvas;
    }
    case 'lasso':
      fillPath(context, shape.path, width, height);
      return canvas;
    case 'subject': {
      const mask = await sampled(shape, picture, sources, (pixels) =>
        cachedSubjectMask(pixels, sources.status),
      );
      return maskCanvas(mask, width, height);
    }
    case 'color': {
      const [, copyContext] = createCanvas(width, height);
      await sampled(shape, picture, sources, async (pixels) => {
        copyContext.drawImage(pixels, 0, 0, width, height);
      });
      const { data } = copyContext.getImageData(0, 0, width, height);
      const chosen = selectColor(
        data,
        width,
        height,
        shape.x * width,
        shape.y * height,
        shape.tolerance,
        shape.contiguous,
      );
      context.putImageData(new ImageData(chosen, width, height), 0, 0);
      return canvas;
    }
    case 'layer': {
      const drawn = await sources.layer(shape.jobs);
      if (drawn) {
        context.drawImage(drawn, 0, 0, width, height);
        drawn.close();
      }
      return canvas;
    }
    case 'area':
      return areaCanvas(shape.area, picture, sources);
  }
}

/** The area as a mask the size of `picture`: opaque where it is. */
export async function areaCanvas(
  area: AreaDraw,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<OffscreenCanvas> {
  const { width, height } = picture;
  let [canvas, context] = createCanvas(width, height);
  for (const { op, shape } of area.parts) {
    const drawn = await shapeCanvas(shape, picture, sources);
    context.globalCompositeOperation = FOLD[op] ?? 'source-over';
    context.drawImage(drawn, 0, 0);
  }
  context.globalCompositeOperation = 'source-over';
  if (area.feather > 0) {
    const sigma = (Math.min(width, height) * area.feather) / 200;
    canvas = blurCanvas(canvas, sigma);
    const soft = canvas.getContext('2d');
    if (!soft) throw new Error('Canvas is not available.');
    context = soft;
  }
  if (area.invert) invert(context);
  return canvas;
}

/** Whether any pixel of the mask is (even a little) in the area. */
export function isEmptyMask(canvas: OffscreenCanvas): boolean {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i]) return false;
  return true;
}
