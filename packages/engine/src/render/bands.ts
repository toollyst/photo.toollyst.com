import type { PartOf } from '../core/types';
import { breath } from './breath';
import { createCanvas } from './canvas';

/** A picture larger than this is worked on a band of rows at a time. */
export const AT_ONCE = 4_000_000;
/** The rows of a band, at least; as many as four times what is read round it. */
const BAND = 512;

/**
 * Worker only. A large picture changed some rows at a time, each band read
 * with `margin` more rows round it (as far as `change` reads): the same
 * picture for a fraction of the memory, and between the bands the worker
 * answers whoever asks (the view moved, a newer value), or stops (`check`).
 */
export async function inBands(
  input: ImageBitmap,
  margin: number,
  change: (
    data: Uint8ClampedArray,
    width: number,
    height: number,
    part: PartOf,
    /** Which of the rows are this band's own: the rest is round it. */
    own: { from: number; end: number },
  ) => void,
  check: () => void,
): Promise<OffscreenCanvas> {
  const { width, height } = input;
  const whole = { width, height };
  const band = Math.max(BAND, margin * 4);
  const [canvas, context] = createCanvas(width, height);
  const [, rows] = createCanvas(width, Math.min(height, band + 2 * margin));
  // Each band's rows alone, whatever the last one left.
  rows.globalCompositeOperation = 'copy';
  for (let top = 0; top < height; top += band) {
    check();
    const from = Math.max(0, top - margin);
    const tall = Math.min(height, top + band + margin) - from;
    rows.drawImage(input, 0, -from);
    const image = rows.getImageData(0, 0, width, tall);
    const kept = Math.min(band, height - top);
    const own = { from: top - from, end: top - from + kept };
    change(image.data, width, tall, { x: 0, y: from, whole }, own);
    context.putImageData(image, 0, from, 0, top - from, width, kept);
    await breath();
  }
  return canvas;
}
