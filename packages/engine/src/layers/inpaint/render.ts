import { createCanvas } from '../../render/canvas';
import { type MaskValues, maskOf } from '../../render/mask/mask';
import { alphaOf, canvasOf, samplePicture } from '../../render/strokes/retouch';
import { inpaint as fill } from '../../retouch/patch-match';
import type { LayerRenderer } from '../define';
import { modelFill } from './model-fill';
import { FILLED, fillParts } from './parts';
import type { inpaint } from './spec';

export const renderInpaint: LayerRenderer<typeof inpaint.props> = async (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  const [out, outContext] = createCanvas(width, height);
  // The area is the layer's mask: the engine shows the fill only there.
  const mask = await maskOf(
    props as unknown as MaskValues,
    input,
    context.status,
    // A selection's pixels, or a layer to clip by.
    { clip: context.layer, asset: context.asset },
  );
  if (!mask) return out;
  const parts = fillParts(alphaOf(mask, FILLED), width, height, props);
  if (!parts.length) return out;
  const byModel = props.fill === 'model';
  if (!byModel) context.status('Filling the area…');
  const source = samplePicture(input, props.sample, context);
  // Where each fill reads from: the picture with the fills before it.
  const [work, workContext] =
    parts.length > 1 ? createCanvas(width, height) : [null, null];
  workContext?.drawImage(source, 0, 0);
  for (const { area, own, avoid } of parts) {
    const [crop, cropContext] = createCanvas(area.width, area.height);
    cropContext.drawImage(work ?? source, -area.x, -area.y);
    const picture = cropContext.getImageData(0, 0, area.width, area.height);
    const cropped = {
      width: area.width,
      height: area.height,
      data: picture.data,
    };
    const filled = byModel
      ? await modelFill(cropped, own, context.status)
      : fill(cropped, own, { seed: props.seed, avoid });
    // Only the fill: the rest stays clear, over the photo as it is.
    for (let i = 0; i < own.length; i++) {
      if (!own[i]) filled.data[i * 4 + 3] = 0;
    }
    crop.width = 0;
    const piece = canvasOf(filled);
    outContext.drawImage(piece, area.x, area.y);
    workContext?.drawImage(piece, area.x, area.y);
  }
  if (work) work.width = 0;
  return out;
};
