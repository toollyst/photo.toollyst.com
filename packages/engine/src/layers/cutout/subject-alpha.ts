import { createCanvas } from '../../render/canvas';
import { guidedFilter } from '../../retouch/guided-filter';
import { edgeCurve, REFINE_EPS, refineRadius } from './edge';
import { maskCanvas, type SubjectMask } from './segment';

/** Worker only. How much of each pixel a cutout keeps of the subject a model found. */

/**
 * The mask's edge found again from the photo: a guided filter, `refine` %
 * of the shorter side round each pixel, keeps the mask where the photo is
 * flat and snaps its edge to the photo's edges where it has one. The model
 * sees the photo small; the edge follows the real outline at full size, and
 * a dark rim on a pale ground stays whole, since the mask still says what
 * belongs to the subject.
 */
function refined(alpha: ImageData, input: ImageBitmap, refine: number) {
  const { width, height } = alpha;
  const [, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const pixels = context.getImageData(0, 0, width, height).data;
  const count = width * height;
  const guide = new Float32Array(count);
  const mask = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    guide[p] =
      (0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]) / 255;
    mask[p] = alpha.data[i + 3] / 255;
  }
  const radius = refineRadius(width, height, refine);
  const [kept] = guidedFilter(guide, [mask], width, height, radius, REFINE_EPS);
  for (let p = 0; p < count; p++) {
    alpha.data[p * 4 + 3] = Math.round(Math.max(0, Math.min(1, kept[p])) * 255);
  }
}

/**
 * The model's mask scaled up to the photo, its edge shaped at full size by
 * the cutout's own values: what a cutout cuts by, and what one starts from
 * as it is painted on. On its canvas, and as its pixels.
 */
export function subjectAlpha(
  mask: SubjectMask,
  input: ImageBitmap,
  { refine, edge }: { refine: number; edge: number },
): { canvas: OffscreenCanvas; alpha: ImageData } {
  const { width, height } = input;
  const canvas = maskCanvas(mask, width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  const alpha = context.getImageData(0, 0, width, height);
  if (refine > 0) refined(alpha, input, refine);
  const curve = edgeCurve(edge);
  for (let i = 3; i < alpha.data.length; i += 4) {
    alpha.data[i] = Math.round(curve(alpha.data[i] / 255) * 255);
  }
  context.putImageData(alpha, 0, 0);
  return { canvas, alpha };
}
