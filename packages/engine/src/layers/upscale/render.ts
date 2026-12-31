import { colorSink, hasTransparency, withAlpha } from '../../core/pixels/tiles';
import { breath } from '../../render/breath';
import { createCanvas } from '../../render/canvas';
import { type Asker, answered, NOT_KEPT } from '../../render/models/answering';
import { pictureKept, pixelsHash } from '../../render/models/model-pictures';
import type { LayerRenderer, RenderContext } from '../define';
import { MISSING_MODEL, upscaledSize, upscaler } from './model';
import { type upscale, upscaleFactor } from './spec';

/*
 * Worker only. Upscales with the upscale item's model (`model.ts`).
 *
 * A quick preview (a large photo, computed on a smaller copy first) is the
 * copy scaled smoothly: the same size and place as the result, without the
 * model, which runs once, on the full-size photo, when the edits settle.
 *
 * What the model draws is kept (`render/models/model-pictures.ts`): a look at the
 * photo (an agent's render or check), or the photo opened again, takes it
 * from there, and one asked while it draws waits for it. A picture looked
 * back at that no answer is kept of is the copy scaled smoothly too.
 */

/** The photo's rows enlarged at a time. */
const ROWS = 128;

/** What the model draws of a picture, `factor` times larger: its colors, RGB bytes. */
async function drawnBy(
  input: ImageBitmap,
  factor: 2 | 4,
  status: RenderContext['status'],
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const { draw } = await upscaler(factor, status);
  const { width, height } = input;
  const [source, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const picture = context.getImageData(0, 0, width, height);
  source.width = 0;
  const colors = new Uint8ClampedArray(width * height * factor * factor * 3);
  await draw(picture, colorSink(colors, width * factor));
  return colors;
}

/** Those colors with the picture's own transparency, enlarged smoothly: some rows at a time, the worker answering between them. */
async function laid(
  colors: Uint8ClampedArray,
  input: ImageBitmap,
  factor: 2 | 4,
): Promise<OffscreenCanvas> {
  const { width, height } = input;
  const wide = width * factor;
  const [canvas, context] = createCanvas(wide, height * factor);
  const [, rows] = createCanvas(width, Math.min(height, ROWS + 2));
  rows.globalCompositeOperation = 'copy';
  for (let top = 0; top < height; top += ROWS) {
    // With the row over and under them, which the alpha is read between.
    const from = Math.max(0, top - 1);
    const tall = Math.min(height, top + ROWS + 1) - from;
    rows.drawImage(input, 0, -from);
    const seen = rows.getImageData(0, 0, width, tall);
    const image = context.createImageData(
      wide,
      Math.min(ROWS, height - top) * factor,
    );
    const { data } = image;
    let at = top * factor * wide * 3;
    for (let i = 0; i < data.length; i += 4, at += 3) {
      data[i] = colors[at];
      data[i + 1] = colors[at + 1];
      data[i + 2] = colors[at + 2];
      data[i + 3] = 255;
    }
    if (hasTransparency(seen)) {
      withAlpha(image, seen, { x: 0, y: top - from }, factor);
    }
    context.putImageData(image, 0, top * factor);
    await breath();
  }
  return canvas;
}

/** The picture made larger, and no more. */
function smoothly(input: ImageBitmap, factor: 2 | 4): OffscreenCanvas {
  const [canvas, context] = createCanvas(
    input.width * factor,
    input.height * factor,
  );
  context.drawImage(input, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function upscaleWithModel(
  input: ImageBitmap,
  factor: 2 | 4,
  status: RenderContext['status'],
  asker: Asker | undefined,
): Promise<OffscreenCanvas> {
  const colors = await answered(
    {
      kind: 'upscale',
      item: 'upscale',
      ask: `x${factor}`,
      named: `x${factor}`,
      on: input,
      hash: () => pixelsHash(input),
      missing: MISSING_MODEL,
    },
    asker,
    pictureKept({ width: input.width * factor, height: input.height * factor }),
    () => drawnBy(input, factor, status),
  );
  return laid(colors, input, factor);
}

export const renderUpscale: LayerRenderer<typeof upscale.props> = (
  input,
  props,
  { scale, status, asker },
) => {
  const factor = upscaleFactor(props);
  // The full-size result must fit in a canvas here, the preview's too.
  upscaledSize(input, factor, scale);
  if (scale < 1) return smoothly(input, factor);
  return upscaleWithModel(input, factor, status, asker).catch((error) => {
    // Looked back at: as large, without what no one kept.
    if (error !== NOT_KEPT) throw error;
    asker?.answers.keptOnly?.smoothed?.();
    return smoothly(input, factor);
  });
};
