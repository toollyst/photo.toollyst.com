// Worker only.
import { createCanvas } from '../../render/canvas';
import { type MaskValues, maskOf } from '../../render/mask';
import { readPast } from '../../render/past-edges';
import { canvasOf, samplePicture } from '../../render/retouch';
import { healPatch } from '../../retouch/membrane';
import {
  cropOf,
  filledBox,
  landedBox,
  patchPlan,
  throughAlpha,
} from '../../retouch/patch-area';
import { inpaint as fill } from '../../retouch/patch-match';
import type { PixelBox, Pixels } from '../../retouch/pixels';
import {
  type PixelPoint,
  readAt,
  sourcesBox,
  sourcesIn,
} from '../../retouch/plane';
import type { LayerRenderer } from '../define';
import type { patch } from './spec';

/** A box of the picture, its pixels (clear off the picture). */
function read(picture: CanvasImageSource, box: PixelBox): Pixels {
  const [, ctx] = createCanvas(box.width, box.height);
  ctx.drawImage(picture, -box.x, -box.y);
  const { data } = ctx.getImageData(0, 0, box.width, box.height);
  return { width: box.width, height: box.height, data };
}

/** The picture brought to `box` along the plane; clear where nothing comes. */
function alongPlane(
  picture: CanvasImageSource,
  box: PixelBox,
  mover: (point: PixelPoint) => PixelPoint,
  width: number,
  height: number,
): Pixels {
  const sources = sourcesIn(box, mover);
  const from = sourcesBox(sources, width, height);
  return from
    ? readAt(read(picture, from), from, sources, box)
    : {
        width: box.width,
        height: box.height,
        data: new Uint8ClampedArray(box.width * box.height * 4),
      };
}

export const renderPatch: LayerRenderer<typeof patch.props> = async (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  const [out, outContext] = createCanvas(width, height);
  const mask = await maskOf(
    props as unknown as MaskValues,
    input,
    context.status,
    {
      clip: context.layer,
      asset: context.asset,
    },
    context.asker,
  );
  if (!mask) return out;
  const maskContext = mask.getContext('2d');
  if (!maskContext) throw new Error('Canvas is not available.');
  const { data: maskData } = maskContext.getImageData(0, 0, width, height);
  const area = new Uint8Array(width * height);
  for (let i = 0; i < area.length; i++) area[i] = maskData[i * 4 + 3];
  const { landing, take, mover } = patchPlan(area, width, height, props);
  const picture = samplePicture(input, props.sample, context);
  // What the landed patch meets: the picture, filled where it was moved from.
  let met: CanvasImageSource = picture;
  const moved = props.mode === 'move' && filledBox(area, width, height);
  if (moved) {
    context.status('Filling where it was…');
    const { hole, box } = moved;
    const filled = fill(read(picture, box), cropOf(hole, width, box), {
      seed: props.seed,
    });
    const shown = canvasOf(throughAlpha(filled, cropOf(area, width, box)));
    outContext.drawImage(shown, box.x, box.y);
    const [base, baseContext] = createCanvas(width, height);
    baseContext.drawImage(picture, 0, 0);
    baseContext.drawImage(shown, box.x, box.y);
    met = base;
  }
  const landed = landedBox(landing, width, height);
  if (!landed) return out;
  const { hole, box } = landed;
  const dest = read(met, box);
  const source = mover
    ? alongPlane(picture, box, mover, width, height)
    : await readPast(
        { ...box, x: box.x + take.dx, y: box.y + take.dy },
        width,
        height,
        (ctx) => ctx.drawImage(picture, 0, 0),
        context.uncropped,
      );
  const own = cropOf(hole, width, box);
  const made = props.adapt === 'copy' ? source : healPatch(dest, source, own);
  // Only the patch, fading in at the mask's soft edge.
  outContext.drawImage(
    canvasOf(throughAlpha(made, cropOf(landing, width, box))),
    box.x,
    box.y,
  );
  return out;
};
