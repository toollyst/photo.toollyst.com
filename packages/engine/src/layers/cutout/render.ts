import { contactShadow, type ShadowPart, subjectBox } from '../../core/subject';
import type { Rect } from '../../core/types';
import { defringe } from '../../filters/matting';
import { decontaminated } from '../../render/blend';
import { blurCanvas } from '../../render/blur';
import { createCanvas } from '../../render/canvas';
import { type MaskValues, MISSING_AREA, maskOf } from '../../render/mask';
import { guidedFilter } from '../../retouch/guided-filter';
import type { PropsOf } from '../../schema';
import type { LayerRenderer, RenderContext } from '../define';
import { backgroundBlur, edgeCurve, REFINE_EPS, refineRadius } from './edge';
import { cachedSubjectMask, maskCanvas } from './segment';
import type { cutout } from './spec';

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

type Props = PropsOf<typeof cutout.props>;

/** What is kept of the photo: cut out, its alpha the mask's, and where it stands (0–1). */
type Cut = {
  subject: OffscreenCanvas;
  alpha: Uint8ClampedArray;
  box: Rect | null;
};

/** A side of the copy a kept part's box is told on. */
const BOX_CELLS = 256;

/** The box round what a mask keeps, as `subjectBox` tells the model's. */
function keptBox(mask: OffscreenCanvas): Rect | null {
  const [, context] = createCanvas(BOX_CELLS, BOX_CELLS);
  context.drawImage(mask, 0, 0, BOX_CELLS, BOX_CELLS);
  const { data } = context.getImageData(0, 0, BOX_CELLS, BOX_CELLS);
  const cells = new Float32Array(BOX_CELLS * BOX_CELLS);
  for (let i = 0; i < cells.length; i++) cells[i] = data[i * 4 + 3] / 255;
  return subjectBox({ size: BOX_CELLS, data: cells });
}

/** The part given to keep (`keep`), its edge as it was given: the old background's color taken from along it, then cut. */
async function cutToKeep(
  input: ImageBitmap,
  { keep, fringe }: Props,
  context: RenderContext,
): Promise<Cut> {
  const { width, height } = input;
  const mask = await maskOf(
    {
      mask: 'area',
      maskSelection: keep,
      maskFeather: 0,
      maskInvert: false,
    } as MaskValues,
    input,
    context.status,
    { clip: context.layer, asset: context.asset },
    context.asker,
  );
  if (!mask) throw new Error(MISSING_AREA);
  const clean = fringe > 0 ? decontaminated(input, mask, fringe) : null;
  const [subject, subjectContext] = createCanvas(width, height);
  subjectContext.drawImage(mask, 0, 0);
  const alpha = subjectContext.getImageData(0, 0, width, height).data;
  subjectContext.globalCompositeOperation = 'source-in';
  subjectContext.drawImage(clean ?? input, 0, 0);
  clean?.close();
  return { subject, alpha, box: keptBox(mask) };
}

/** The main subject, as the model finds it. */
async function cutToSubject(
  input: ImageBitmap,
  props: Props,
  context: RenderContext,
): Promise<Cut> {
  // Changing the background or edges reuses the model's mask.
  const mask = await cachedSubjectMask(input, context.status, context.asker);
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
  return { subject, alpha: alpha.data, box: subjectBox(mask) };
}

export const renderCutout: LayerRenderer<typeof cutout.props> = async (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  const cut = await (props.keep ? cutToKeep : cutToSubject)(
    input,
    props,
    context,
  );
  const { subject, alpha } = cut;
  const box = props.background === 'blur' ? null : cut.box;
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
    const radius = backgroundBlur(width, height, props.blur);
    canvasContext.drawImage(blurredBackground(input, alpha, radius), 0, 0);
  } else if (props.background === 'color') {
    canvasContext.fillStyle = props.color;
    canvasContext.fillRect(0, 0, width, height);
  }
  drawShadow(canvasContext, shadow);
  canvasContext.drawImage(subject, 0, 0);
  return canvas;
};
