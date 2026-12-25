import { stableStringify } from '../../core/hash';
import { grainNoise } from '../../filters/grain';
import { AT_ONCE } from '../../render/bands';
import { breath } from '../../render/breath';
import { keptBriefly } from '../../render/briefly';
import { createCanvas } from '../../render/canvas';
import type { PixelBox } from '../../retouch/pixels';
import type { PropsOf } from '../../schema';
import type { LayerRenderer } from '../define';
import type { grain } from './spec';

/** The rows of a large picture its grain is laid on at a time. */
const BAND = 512;

/** The grain drawn last over a picture that small, at its size. */
const sheets = keptBriefly<{ key: string; sheet: OffscreenCanvas }>(
  'grain',
  ({ sheet }) => sheet.width * sheet.height * 4,
);

export const renderGrain: LayerRenderer<typeof grain.props> = async (
  input,
  props,
  { scale, part, check },
) => {
  if (props.amount === 0) return input;
  // A preview keeps grains at least a pixel wide (or as fine as asked):
  // finer ones would only cost time.
  const size = Math.max(Math.min(1, props.size), props.size * scale);
  const { x, y, whole } = part ?? { x: 0, y: 0, whole: input };
  const across = Math.ceil(whole.width / size);
  const down = Math.ceil(whole.height / size);
  // How wide and tall a grain is drawn, and the grains the input lies on,
  // a few more round a part of the photo: they are drawn smoothly.
  const wide = whole.width / across;
  const tall = whole.height / down;
  const left = Math.max(0, Math.floor(x / wide) - 2);
  const top = Math.max(0, Math.floor(y / tall) - 2);
  const right = Math.min(across, Math.ceil((x + input.width) / wide) + 2);
  const bottom = Math.min(down, Math.ceil((y + input.height) / tall) + 2);
  const box = { x: left, y: top, width: right - left, height: bottom - top };
  const [canvas, context] = createCanvas(input.width, input.height);
  context.drawImage(input, 0, 0);
  context.globalCompositeOperation = 'overlay';
  context.globalAlpha = (props.amount / 100) * 0.6;
  const lay = (
    on: OffscreenCanvasRenderingContext2D,
    noise = noiseOf(across, down, props, box),
  ) =>
    on.drawImage(
      noise,
      left * wide - x,
      top * tall - y,
      box.width * wide,
      box.height * tall,
    );
  // A picture no larger than a copy keeps its grain as drawn: how strong it
  // is, dragged, only lays it on again.
  if (input.width * input.height > AT_ONCE) {
    // Some rows at a time, so the worker can answer or stop between them.
    const noise = noiseOf(across, down, props, box);
    for (let row = 0; row < input.height; row += BAND) {
      check();
      context.save();
      context.beginPath();
      context.rect(0, row, input.width, BAND);
      context.clip();
      lay(context, noise);
      context.restore();
      await breath();
    }
  } else {
    const { amount: _amount, ...drawn } = props;
    const key = stableStringify([across, down, box, wide, tall, x, y, drawn]);
    let kept = sheets.last();
    if (kept?.key !== key) {
      const [sheet, on] = createCanvas(input.width, input.height);
      lay(on);
      kept = { key, sheet };
    }
    sheets.keep(kept);
    context.drawImage(kept.sheet, 0, 0);
  }
  return canvas;
};

/** The noise of the grains in `box`, a pixel a grain. */
function noiseOf(
  across: number,
  down: number,
  props: PropsOf<typeof grain.props>,
  box: PixelBox,
): OffscreenCanvas {
  const [noise, context] = createCanvas(box.width, box.height);
  const image = context.createImageData(noise.width, noise.height);
  image.data.set(grainNoise(across, down, props, box));
  context.putImageData(image, 0, 0);
  return noise;
}
