import { contactShadow, type ShadowPart, subjectBox } from '../../core/subject';
import { defringe } from '../../filters/matting';
import { blurCanvas } from '../../render/blur';
import { createCanvas } from '../../render/canvas';
import { guidedFilter } from '../../retouch/guided-filter';
import type { LayerRenderer } from '../define';
import { cachedSubjectMask, maskCanvas } from './segment';
import type { cutout } from './spec';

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
  const radius = Math.max(
    1,
    Math.round((Math.min(width, height) * refine) / 100),
  );
  const [kept] = guidedFilter(guide, [mask], width, height, radius, REFINE_EPS);
  for (let p = 0; p < count; p++) {
    alpha.data[p * 4 + 3] = Math.round(Math.max(0, Math.min(1, kept[p])) * 255);
  }
}

/** Below this spread of the photo's gray (squared, 0–1) a box is flat, and the mask is smoothed there. */
const REFINE_EPS = 1e-4;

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

/** The soft shadow the subject stands on, drawn under where it will go. */
function drawShadow(
  context: OffscreenCanvasRenderingContext2D,
  parts: readonly ShadowPart[],
) {
  for (const { cx, cy, rx, ry, blur, alpha } of parts) {
    const pad = Math.ceil(blur * 3) + 1;
    const [part, partContext] = createCanvas(2 * (rx + pad), 2 * (ry + pad));
    partContext.beginPath();
    partContext.ellipse(rx + pad, ry + pad, rx, ry, 0, 0, 2 * Math.PI);
    partContext.fill();
    context.save();
    context.globalAlpha = alpha;
    context.drawImage(blurCanvas(part, blur), cx - rx - pad, cy - ry - pad);
    context.restore();
  }
}

export const renderCutout: LayerRenderer<typeof cutout.props> = async (
  input,
  props,
  context,
) => {
  // Changing the background or edges reuses the model's mask.
  const mask = await cachedSubjectMask(input, context.status);
  const { width, height } = input;

  // Scale the model's mask up to the photo, then shape its edge at full size.
  const subject = maskCanvas(mask, width, height);
  const subjectContext = subject.getContext('2d');
  if (!subjectContext) throw new Error('Canvas is not available.');
  const alpha = subjectContext.getImageData(0, 0, width, height);
  if (props.refine > 0) refined(alpha, input, props.refine);
  const curve = edgeCurve(props.edge);
  for (let i = 3; i < alpha.data.length; i += 4) {
    alpha.data[i] = Math.round(curve(alpha.data[i] / 255) * 255);
  }
  subjectContext.putImageData(alpha, 0, 0);
  subjectContext.globalCompositeOperation = 'source-in';
  subjectContext.drawImage(input, 0, 0);
  if (props.defringe > 0) {
    const cut = subjectContext.getImageData(0, 0, width, height);
    defringe(cut.data, width, height, props.defringe * context.scale);
    subjectContext.putImageData(cut, 0, 0);
  }
  const box = props.background === 'blur' ? null : subjectBox(mask);
  const shadow = box
    ? contactShadow(
        {
          x: box.x * width,
          y: box.y * height,
          width: box.width * width,
          height: box.height * height,
        },
        {
          strength: props.shadow,
          size: props.shadowSize,
          softness: props.shadowSoftness,
        },
        height,
      )
    : [];
  if (props.background === 'transparent' && !shadow.length) return subject;

  const [canvas, canvasContext] = createCanvas(width, height);
  if (props.background === 'blur') {
    const radius = (Math.min(width, height) * props.blur) / 100;
    canvasContext.drawImage(blurredBackground(input, alpha.data, radius), 0, 0);
  } else if (props.background === 'color') {
    canvasContext.fillStyle = props.color;
    canvasContext.fillRect(0, 0, width, height);
  }
  drawShadow(canvasContext, shadow);
  canvasContext.drawImage(subject, 0, 0);
  return canvas;
};
