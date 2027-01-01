import type { Size, Stroke } from '../../core/types';
import { createCanvas } from '../../render/canvas';
import {
  type Retouch,
  samplePicture,
  strokeCoverage,
} from '../../render/strokes/retouch';
import {
  pictureKey,
  settingsKey,
  strokeKeys,
} from '../../render/strokes/stroke-cache';
import { keepCanvas, resumedCanvas } from '../../render/strokes/stroke-canvas';
import { clipBox, type PixelBox } from '../../retouch/pixels';
import {
  blurred,
  dryOf,
  letThrough,
  rubReach,
  sharpened,
  smudgeStroke,
  wetOf,
} from '../../retouch/rub';
import { strokeBounds } from '../../retouch/strokes';
import type { LayerRenderer } from '../define';
import { rub } from './spec';

type Context = OffscreenCanvasRenderingContext2D;

const alphaIn = (
  stroke: Stroke,
  box: PixelBox,
  width: number,
  height: number,
) => {
  const canvas = strokeCoverage(stroke, box, width, height);
  const { data } = (canvas.getContext('2d') as Context).getImageData(
    0,
    0,
    box.width,
    box.height,
  );
  const alpha = new Uint8Array(box.width * box.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  return alpha;
};

/** The pixels a stroke works on, past its edge as far as it reads; null when none of it is on the picture, a copy `scale` times as large. */
export const rubBox = (
  stroke: Stroke,
  width: number,
  height: number,
  scale = 1,
): PixelBox | null => {
  const { rub: mode = 'smudge', strength = 50, erase } = stroke;
  const short = Math.min(width, height);
  const past = erase ? 1 : rubReach(mode, strength, short, scale);
  return clipBox(strokeBounds(stroke, width, height, past), width, height);
};

/** What a stroke makes of the picture in its `box` (`pixels`). */
export function rubbed(
  pixels: ArrayLike<number>,
  box: PixelBox,
  stroke: Stroke,
  width: number,
  height: number,
  scale = 1,
): Uint8ClampedArray<ArrayBuffer> {
  const { rub: mode = 'smudge', strength = 50 } = stroke;
  const wet = wetOf(pixels, box);
  if (mode === 'smudge') smudgeStroke(wet, stroke, width, height);
  else {
    const by = mode === 'blur' ? blurred : sharpened;
    letThrough(
      wet,
      by(wet, strength, Math.min(width, height), scale),
      alphaIn(stroke, box, width, height),
    );
  }
  return dryOf(wet);
}

/** One stroke rubbed into what `on` holds; erased, `picture` is there again. */
function rubOnto(
  on: Context,
  picture: CanvasImageSource,
  stroke: Stroke,
  { width, height }: Size,
  scale: number,
) {
  const box = rubBox(stroke, width, height, scale);
  if (!box) return;
  const now = on.getImageData(box.x, box.y, box.width, box.height);
  if (!stroke.erase) {
    now.data.set(rubbed(now.data, box, stroke, width, height, scale));
  } else {
    const [canvas, context] = createCanvas(box.width, box.height);
    context.drawImage(picture, -box.x, -box.y);
    const was = context.getImageData(0, 0, box.width, box.height).data;
    canvas.width = 0;
    const wet = wetOf(now.data, box);
    letThrough(wet, wetOf(was, box), alphaIn(stroke, box, width, height));
    now.data.set(dryOf(wet));
  }
  on.putImageData(now, box.x, box.y);
}

/** One stroke on what other retouching paints (`render/find-source.ts`). */
export function rubStroke(retouch: Retouch, stroke: Stroke) {
  const { width, height } = retouch;
  const box = rubBox(stroke, width, height);
  if (!box) return;
  if (stroke.erase) {
    retouch.erase(box, retouch.coverage(stroke, box));
    return;
  }
  const pixels = retouch.read(box);
  const [all, context] = createCanvas(box.width, box.height);
  context.fillRect(0, 0, box.width, box.height);
  retouch.paint(
    box,
    { ...pixels, data: rubbed(pixels.data, box, stroke, width, height) },
    all,
  );
}

/** On a layer, rubbing what shows through it: the layer with what was rubbed alone, not all that is under it. */
function onlyRubbed(
  rubbed: OffscreenCanvas,
  picture: CanvasImageSource,
  input: ImageBitmap,
  strokes: readonly Stroke[],
): OffscreenCanvas {
  const { width, height } = input;
  const [canvas, on] = createCanvas(width, height);
  on.drawImage(input, 0, 0);
  for (const stroke of strokes) {
    const box = clipBox(strokeBounds(stroke, width, height, 1), width, height);
    if (!box) continue;
    const [now, was] = [rubbed, picture].map((source) => {
      const [, context] = createCanvas(box.width, box.height);
      context.drawImage(source, -box.x, -box.y);
      return context.getImageData(0, 0, box.width, box.height);
    });
    const pixels = on.getImageData(box.x, box.y, box.width, box.height);
    const [a, b, out] = [now, was, pixels].map(
      ({ data }) => new Uint32Array(data.buffer),
    );
    for (let i = 0; i < out.length; i++) if (a[i] !== b[i]) out[i] = a[i];
    on.putImageData(pixels, box.x, box.y);
  }
  return canvas;
}

export const renderRub: LayerRenderer<typeof rub.props> = async (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  const picture = samplePicture(input, props.sample, context);
  const reads = [
    pictureKey(input),
    props.sample === 'all' ? pictureKey(context.under) : '',
  ].join(' ');
  const keys = strokeKeys(
    `rub ${width}x${height} ${settingsKey(rub.props, props, 'strokes')} ${reads}`,
    props.strokes,
  );
  const {
    canvas,
    context: on,
    done,
    from,
  } = resumedCanvas<null>(keys, width, height);
  if (!done) on.drawImage(picture, 0, 0);
  for (const stroke of props.strokes.slice(done)) {
    rubOnto(on, picture, stroke, input, context.scale);
  }
  await keepCanvas(keys, from, canvas, null);
  return props.sample === 'all' && context.under
    ? onlyRubbed(canvas, picture, input, props.strokes)
    : canvas;
};
