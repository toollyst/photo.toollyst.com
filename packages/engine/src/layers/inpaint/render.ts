import { type Asker, digestOf, lookingAt } from '../../render/answering';
import { breath, taken } from '../../render/breath';
import { createCanvas } from '../../render/canvas';
import { type MaskValues, maskOf } from '../../render/mask';
import { alphaOf, canvasOf, samplePicture } from '../../render/retouch';
import { inpaintSteps } from '../../retouch/patch-match';
import type { PropsOf } from '../../schema';
import type { LayerRenderer, RenderContext } from '../define';
import { maskSaid } from '../mask';
import { layerReads } from '../refs';
import { modelFill, REMOVING } from './model-fill';
import { FILLED, fillParts } from './parts';
import type { inpaint } from './spec';

/** Which holes these are, as the document says them (the layer's mask, and what it is filled from), and who asks, of what. */
async function askingFor(
  props: PropsOf<typeof inpaint.props>,
  { asker, under }: RenderContext,
): Promise<{ holes: string; asker: Asker | undefined }> {
  const holes = await digestOf([maskSaid(props), props.sample]);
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

const FILLING = 'Filling the area…';

/** Answers whoever waits on the worker, and goes on only while the fill is wanted. */
async function rest({ check }: RenderContext) {
  await breath();
  check();
}

/** Longer than this, how much is left can be told by how long it took so far, in ms. */
const TOLD_AFTER = 2000;

/** Tells how much of a fill is done (0–1), each percent once, and how long is left. */
function percentOf({ progress }: RenderContext, message: string) {
  const since = performance.now();
  let last = 0;
  return (done: number) => {
    const percent = Math.floor(done * 100);
    if (percent <= last) return;
    last = percent;
    const took = performance.now() - since;
    const left =
      took > TOLD_AFTER ? (took * (1 - done)) / done / 1000 : undefined;
    progress(percent, 100, left, message);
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
  const source = samplePicture(input, props.sample, context);
  // Where each fill reads from: the picture with the fills before it.
  const [work, workContext] =
    parts.length > 1 ? createCanvas(width, height) : [null, null];
  workContext?.drawImage(source, 0, 0);
  const asked = byModel ? await askingFor(props, context) : null;
  const far = percentOf(context, FILLING);
  /** How many of the holes the model has drawn, once it has to draw one. */
  let told = false;
  const tells = (done: number) => {
    told = true;
    context.progress(done, parts.length, undefined, REMOVING);
  };
  for (const [index, { area, own, hole, avoid }] of parts.entries()) {
    if (index) await rest(context);
    const [crop, cropContext] = createCanvas(area.width, area.height);
    cropContext.drawImage(work ?? source, -area.x, -area.y);
    const picture = cropContext.getImageData(0, 0, area.width, area.height);
    const cropped = {
      width: area.width,
      height: area.height,
      data: picture.data,
    };
    const filled = asked
      ? await modelFill(cropped, hole ?? own, context.status, {
          // The holes before it are drawn in by then.
          ask: `${asked.holes} ${index + 1}/${parts.length}`,
          on: { width, height },
          asker: asked.asker,
          runs: () => tells(index),
        })
      : await taken(
          inpaintSteps(
            cropped,
            own,
            { seed: props.seed, avoid },
            // The smaller copy comes at once; the photo itself takes a while.
            context.scale < 1
              ? undefined
              : (done) => far((index + done) / parts.length),
          ),
          () => {
            context.check();
            return true;
          },
        );
    // Only the fill: the rest stays clear, over the photo as it is.
    for (let i = 0; i < own.length; i++) {
      if (!own[i]) filled.data[i * 4 + 3] = 0;
    }
    crop.width = 0;
    const piece = canvasOf(filled);
    outContext.drawImage(piece, area.x, area.y);
    workContext?.drawImage(piece, area.x, area.y);
    if (told) tells(index + 1);
  }
  if (work) work.width = 0;
  return out;
};
