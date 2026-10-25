import { createCanvas } from '../../render/canvas';
import type { LayerRenderer, RenderContext } from '../define';
import { pixelsKey, upscaledSize, upscaler } from './model';
import { type upscale, upscaleFactor } from './spec';

/*
 * Worker only. Upscales with the upscale item's model (`model.ts`).
 *
 * A quick preview (a large photo, computed on a smaller copy first) is the
 * copy scaled smoothly: the same size and place as the result, without the
 * model, which runs once, on the full-size photo, when the edits settle.
 */

/**
 * The last result, kept, or the one being drawn: a look at the photo (an
 * agent's render or check) renders it again apart from the photo, and the
 * model takes seconds to minutes. A look asked while it draws waits for
 * it. Only the last one, so it holds one picture.
 */
let last: { key: string; picture: Promise<ImageBitmap> } | null = null;

async function upscaleWithModel(
  input: ImageBitmap,
  factor: 2 | 4,
  status: RenderContext['status'],
): Promise<OffscreenCanvas> {
  const { model, draw } = await upscaler(factor, status);
  const { width, height } = input;
  const [source, sourceContext] = createCanvas(width, height);
  sourceContext.drawImage(input, 0, 0);
  const picture = sourceContext.getImageData(0, 0, width, height);
  source.width = 0;
  const key = `${model}:${factor}:${pixelsKey(picture)}`;
  let drawing = last?.key === key ? last.picture : null;
  if (!drawing) {
    const [drawn, drawnContext] = createCanvas(width * factor, height * factor);
    drawing = draw(picture, {
      read: (box) =>
        drawnContext.getImageData(box.x, box.y, box.width, box.height),
      write: (pixels, x, y) =>
        drawnContext.putImageData(
          new ImageData(
            pixels.data as Uint8ClampedArray<ArrayBuffer>,
            pixels.width,
            pixels.height,
          ),
          x,
          y,
        ),
    }).then(() => createImageBitmap(drawn));
    const before = last;
    const mine = { key, picture: drawing };
    last = mine;
    drawing.then(
      () =>
        void before?.picture.then(
          (old) => old.close(),
          () => undefined,
        ),
      () => {
        // A failed drawing isn't kept: the next look tries again.
        if (last === mine) last = before;
      },
    );
  }
  const result = await drawing;
  const [out, outContext] = createCanvas(result.width, result.height);
  outContext.drawImage(result, 0, 0);
  return out;
}

export const renderUpscale: LayerRenderer<typeof upscale.props> = (
  input,
  props,
  { scale, status },
) => {
  const factor = upscaleFactor(props);
  // The full-size result must fit in a canvas here, the preview's too.
  upscaledSize(input, factor, scale);
  if (scale < 1) {
    const [canvas, context] = createCanvas(
      input.width * factor,
      input.height * factor,
    );
    context.drawImage(input, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  return upscaleWithModel(input, factor, status);
};
