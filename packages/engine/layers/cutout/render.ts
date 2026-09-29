import { blurCanvas } from '../../render/blur';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { MASK_SIZE, subjectMask } from './segment';
import type { cutout } from './spec';

/** The model runs once per input; changing the background or edges reuses its mask. */
const masks = new WeakMap<ImageBitmap, Promise<Float32Array>>();

/** Pushes the mask's soft edge toward a clean cut as `edge` goes from 0 to 100. */
function edgeCurve(edge: number): (alpha: number) => number {
  const half = Math.max(0.02, 0.5 * (1 - edge / 100));
  const low = 0.5 - half;
  const high = 0.5 + half;
  return (alpha) => {
    const t = Math.min(1, Math.max(0, (alpha - low) / (high - low)));
    return t * t * (3 - 2 * t);
  };
}

/**
 * Blurs only what is behind the subject: each pixel averages its background
 * neighbours, weighted by how much background they are, so the subject's
 * colors never bleed into a halo around it.
 */
function blurredBackground(
  input: ImageBitmap,
  subject: Uint8ClampedArray,
  radius: number,
): OffscreenCanvas {
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const pixels = context.getImageData(0, 0, width, height);
  const weights = new ImageData(width, height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const background = 1 - subject[i + 3] / 255;
    for (let c = 0; c < 3; c++) pixels.data[i + c] *= background;
    weights.data[i] = Math.round(background * 255);
    weights.data[i + 3] = 255;
  }
  const blurOf = (data: ImageData) => {
    const [layer, layerContext] = createCanvas(width, height);
    layerContext.putImageData(data, 0, 0);
    return blurCanvas(layer, radius)
      .getContext('2d')
      ?.getImageData(0, 0, width, height).data;
  };
  const colors = blurOf(pixels);
  const weight = blurOf(weights);
  const plain = blurCanvas(input, radius)
    .getContext('2d')
    ?.getImageData(0, 0, width, height).data;
  if (!colors || !weight || !plain) throw new Error('Canvas is not available.');
  const out = context.createImageData(width, height);
  for (let i = 0; i < out.data.length; i += 4) {
    const w = weight[i] / 255;
    // Deep inside a large subject there is no background nearby; the plain
    // blur fills in there, and the subject covers it anyway.
    const mix = Math.min(1, w * 8);
    for (let c = 0; c < 3; c++) {
      const own = w > 0 ? colors[i + c] / w : plain[i + c];
      out.data[i + c] = own * mix + plain[i + c] * (1 - mix);
    }
    out.data[i + 3] = 255;
  }
  context.putImageData(out, 0, 0);
  return canvas;
}

export const renderCutout: LayerRenderer<typeof cutout.props> = async (
  input,
  props,
  context,
) => {
  let pending = masks.get(input);
  if (!pending) {
    pending = subjectMask(input, context.status);
    masks.set(input, pending);
    // A failed attempt shouldn't stick to this input.
    pending.catch(() => masks.delete(input));
  }
  const mask = await pending;
  const { width, height } = input;

  // Scale the model's mask up to the photo, then shape its edge at full size.
  const [small, smallContext] = createCanvas(MASK_SIZE, MASK_SIZE);
  const image = smallContext.createImageData(MASK_SIZE, MASK_SIZE);
  for (let i = 0; i < mask.length; i++) {
    image.data[i * 4 + 3] = Math.round(mask[i] * 255);
  }
  smallContext.putImageData(image, 0, 0);
  const [subject, subjectContext] = createCanvas(width, height);
  subjectContext.drawImage(small, 0, 0, width, height);
  const alpha = subjectContext.getImageData(0, 0, width, height);
  const curve = edgeCurve(props.edge);
  for (let i = 3; i < alpha.data.length; i += 4) {
    alpha.data[i] = Math.round(curve(alpha.data[i] / 255) * 255);
  }
  subjectContext.putImageData(alpha, 0, 0);
  subjectContext.globalCompositeOperation = 'source-in';
  subjectContext.drawImage(input, 0, 0);
  if (props.background === 'transparent') return subject;

  const [canvas, canvasContext] = createCanvas(width, height);
  if (props.background === 'blur') {
    const radius = (Math.min(width, height) * props.blur) / 100;
    canvasContext.drawImage(blurredBackground(input, alpha.data, radius), 0, 0);
  } else {
    canvasContext.fillStyle = props.color;
    canvasContext.fillRect(0, 0, width, height);
  }
  canvasContext.drawImage(subject, 0, 0);
  return canvas;
};
