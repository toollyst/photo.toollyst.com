import { type Asker, digestOf, lookingAt } from '../../render/answering';
import { createCanvas } from '../../render/canvas';
import { type MaskValues, maskOf } from '../../render/mask';
import { alphaOf, canvasOf, samplePicture } from '../../render/retouch';
import { inpaint as fill } from '../../retouch/patch-match';
import type { PropsOf } from '../../schema';
import type { LayerRenderer, RenderContext } from '../define';
import { MASK_PROPS } from '../mask';
import { layerReads } from '../refs';
import { modelFill } from './model-fill';
import { FILLED, fillParts } from './parts';
import type { inpaint } from './spec';

/** Which holes these are, as the document says them (the layer's mask, and what it is filled from), and who asks, of what. */
async function askingFor(
  props: PropsOf<typeof inpaint.props>,
  { asker, under }: RenderContext,
): Promise<{ holes: string; asker: Asker | undefined }> {
  const said = Object.entries(props).filter(([key]) => key in MASK_PROPS);
  const holes = await digestOf([Object.fromEntries(said), props.sample]);
  const reads = layerReads({ id: '', kind: 'inpaint', props });
  const through = props.sample === 'all' && !!under;
  const look = asker?.look;
  if (look?.saw !== 'under' || (!through && !reads.length)) {
    return { holes, asker };
  }
  return {
    holes,
    asker: lookingAt(asker, {
      ...look,
      ...(through ? { through } : {}),
      ...(reads.length ? { with: reads } : {}),
    }),
  };
}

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
  const parts = fillParts(alphaOf(mask, FILLED), width, height, props);
  if (!parts.length) return out;
  const byModel = props.fill === 'model';
  if (!byModel) context.status('Filling the area…');
  const source = samplePicture(input, props.sample, context);
  // Where each fill reads from: the picture with the fills before it.
  const [work, workContext] =
    parts.length > 1 ? createCanvas(width, height) : [null, null];
  workContext?.drawImage(source, 0, 0);
  const asked = byModel ? await askingFor(props, context) : null;
  for (const [index, { area, own, avoid }] of parts.entries()) {
    const [crop, cropContext] = createCanvas(area.width, area.height);
    cropContext.drawImage(work ?? source, -area.x, -area.y);
    const picture = cropContext.getImageData(0, 0, area.width, area.height);
    const cropped = {
      width: area.width,
      height: area.height,
      data: picture.data,
    };
    const filled = asked
      ? await modelFill(cropped, own, context.status, {
          // The holes before it are drawn in by then.
          ask: `${asked.holes} ${index + 1}/${parts.length}`,
          on: { width, height },
          asker: asked.asker,
        })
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
