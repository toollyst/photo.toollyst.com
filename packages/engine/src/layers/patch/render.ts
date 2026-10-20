// Worker only.
import { createCanvas } from '../../render/canvas';
import { type MaskValues, maskOf } from '../../render/mask';
import { canvasOf, samplePicture } from '../../render/retouch';
import { healPatch } from '../../retouch/membrane';
import { inpaint as fill } from '../../retouch/patch-match';
import {
  boundsOf,
  clipBox,
  type PixelBox,
  type Pixels,
} from '../../retouch/pixels';
import {
  alphaMiddle,
  isFlatPlane,
  movedAlpha,
  type PixelPoint,
  planeMover,
  readAt,
  sourcesBox,
  sourcesIn,
} from '../../retouch/plane';
import type { LayerRenderer } from '../define';
import type { patch } from './spec';

/** Mask alpha (0–255) above which a pixel is patched; its soft edge fades in. */
const PATCHED = 4;
/** Larger areas leave too little to fill them from. */
const MOST = 0.5;
/** How far around a moved-from area the fill takes texture, in times its size. */
const AROUND = 2;

/** The mask's alpha (0–255) moved by (dx, dy): clear where nothing comes. */
function shifted(
  alpha: Uint8Array,
  width: number,
  height: number,
  dx: number,
  dy: number,
) {
  const out = new Uint8Array(alpha.length);
  for (let y = Math.max(0, dy); y < Math.min(height, height + dy); y++) {
    const from = (y - dy) * width;
    for (let x = Math.max(0, dx); x < Math.min(width, width + dx); x++) {
      out[y * width + x] = alpha[from + x - dx];
    }
  }
  return out;
}

const holeOf = (alpha: Uint8Array) => alpha.map((a) => (a > PATCHED ? 1 : 0));

const padded = (box: PixelBox, by: number): PixelBox => ({
  x: box.x - by,
  y: box.y - by,
  width: box.width + 2 * by,
  height: box.height + 2 * by,
});

/** A box of the picture, its pixels (clear off the picture). */
function read(picture: CanvasImageSource, box: PixelBox): Pixels {
  const [, ctx] = createCanvas(box.width, box.height);
  ctx.drawImage(picture, -box.x, -box.y);
  const { data } = ctx.getImageData(0, 0, box.width, box.height);
  return { width: box.width, height: box.height, data };
}

/** The part of a whole-picture array in a box. */
function cropOf(values: Uint8Array, width: number, box: PixelBox) {
  const out = new Uint8Array(box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const from = (y + box.y) * width + box.x;
    out.set(values.subarray(from, from + box.width), y * box.width);
  }
  return out;
}

/** `pixels` shown with the box's part of `alpha`, nothing else. */
function throughAlpha(pixels: Pixels, alpha: Uint8Array): Pixels {
  const data = new Uint8ClampedArray(pixels.data);
  for (let i = 0; i < alpha.length; i++) {
    data[i * 4 + 3] = Math.round((data[i * 4 + 3] * alpha[i]) / 255);
  }
  return { ...pixels, data };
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
  );
  if (!mask) return out;
  const maskContext = mask.getContext('2d');
  if (!maskContext) throw new Error('Canvas is not available.');
  const { data: maskData } = maskContext.getImageData(0, 0, width, height);
  const area = new Uint8Array(width * height);
  for (let i = 0; i < area.length; i++) area[i] = maskData[i * 4 + 3];
  const short = Math.min(width, height);
  const dx = Math.round((props.byX / 100) * short);
  const dy = Math.round((props.byY / 100) * short);
  const moving = props.mode !== 'patch';
  // On a plane (Vanishing Point) the area goes along it from its middle,
  // growing or shrinking as the plane does there.
  const plane = { top: props.planeTop, bottom: props.planeBottom };
  const middle = isFlatPlane(plane) ? null : alphaMiddle(area, width);
  const there: PixelPoint | null = middle && [middle[0] + dx, middle[1] + dy];
  const mover =
    middle &&
    there &&
    (moving
      ? planeMover(plane, middle, there, width, height)
      : planeMover(plane, there, middle, width, height));
  // Where the result lands, and how far from it the picture is read.
  const landing = !moving
    ? area
    : mover
      ? movedAlpha(area, width, height, mover)
      : shifted(area, width, height, dx, dy);
  const take = moving ? { dx: -dx, dy: -dy } : { dx, dy };
  const picture = samplePicture(input, props.sample, context);
  // What the landed patch meets: the picture, filled where it was moved from.
  let met: CanvasImageSource = picture;
  if (props.mode === 'move') {
    const hole = holeOf(area);
    const bounds = boundsOf(hole, width, height);
    if (bounds) {
      let count = 0;
      for (const inside of hole) count += inside;
      if (count > width * height * MOST) {
        throw new Error(
          'The area to move is too large. Move at most half the picture.',
        );
      }
      context.status('Filling where it was…');
      const room = Math.ceil(Math.max(bounds.width, bounds.height) * AROUND);
      const box = clipBox(padded(bounds, room), width, height);
      if (box) {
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
    }
  }
  const hole = holeOf(landing);
  const bounds = boundsOf(hole, width, height);
  // A pixel of the picture around it, to meet.
  const box = bounds && clipBox(padded(bounds, 2), width, height);
  if (!box) return out;
  const dest = read(met, box);
  const source = mover
    ? alongPlane(picture, box, mover, width, height)
    : read(picture, { ...box, x: box.x + take.dx, y: box.y + take.dy });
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
