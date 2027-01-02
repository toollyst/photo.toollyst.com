import { createCanvas } from '../../render/canvas';
import { type MaskValues, maskOf } from '../../render/mask/mask';
import { alphaOf, samplePicture } from '../../render/strokes/retouch';
import type { LayerRenderer } from '../define';
import { FILLING, fillHoles, rest } from './fill';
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
    context.asker,
  );
  if (!mask) return out;
  const alpha = alphaOf(mask, FILLED);
  await rest(context);
  // The smaller copy comes at once: a long thing is filled whole there.
  const parts = fillParts(alpha, width, height, {
    ...props,
    pieces: props.pieces && context.scale === 1,
  });
  if (!parts.length) return out;
  const byModel = props.fill === 'model';
  if (!byModel) context.status(FILLING);
  await rest(context);
  await fillHoles(
    samplePicture(input, props.sample, context),
    parts,
    input,
    {
      fill: props.fill,
      photos: props.photos,
      reduce: props.reduce,
      seed: props.seed,
      texture: props.detail / 100,
      holes: { kind: 'inpaint', props },
    },
    context,
    (piece, x, y) => outContext.drawImage(piece, x, y),
  );
  return out;
};
