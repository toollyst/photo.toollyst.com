import { createCanvas } from '../../render/canvas';
import { type MaskValues, maskOf } from '../../render/mask';
import { paintStrokes } from '../../render/mask-shapes';
import { alphaOf, canvasOf, samplePicture } from '../../render/retouch';
import { inpaint as fill } from '../../retouch/patch-match';
import { boundsOf, clipBox } from '../../retouch/pixels';
import { holeRegions } from '../../retouch/regions';
import type { LayerRenderer } from '../define';
import { modelFill } from './model-fill';
import type { inpaint } from './spec';

/**
 * Mask alpha (0–255) above which a pixel is filled. The soft edge past it
 * is filled too and then shows the fill fading into the photo.
 */
const FILLED = 4;
/** Larger areas leave too little to fill them from. */
const MOST = 0.5;
/**
 * How far round each part the model looks, in times its longer side: close,
 * as Photoshop's Remove picks its own context, so the part is filled at
 * nearly its own size from what touches it (wider, the crop is shrunk to
 * the model's 512 and the fill comes back soft). `around` is the texture
 * fill's.
 */
const MODEL_AROUND = 0.6;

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
  const hole = alphaOf(mask, FILLED);
  const bounds = boundsOf(hole, width, height);
  if (!bounds) return out;
  let count = 0;
  for (const inside of hole) count += inside;
  if (count > width * height * MOST) {
    throw new Error(
      'The area to fill is too large. Fill at most half the picture.',
    );
  }
  const byModel = props.fill === 'model';
  if (!byModel) context.status('Filling the area…');
  // The model fills each separate thing from what is round it, at its own
  // size; PatchMatch fills the whole hole at once.
  const regions = byModel ? holeRegions(hole, width, height) : null;
  const parts = regions
    ? regions.boxes.map((box, i) => ({ box, label: i + 1 }))
    : [{ box: bounds, label: 0 }];
  const source = samplePicture(input, props.sample, context);
  // Photoshop's sampling area: where the texture fill may take texture.
  const painted =
    !byModel && props.sampling !== 'auto' && props.samplingStrokes.length
      ? paintedArea(props.samplingStrokes, width, height)
      : null;
  const paintedBox = painted && boundsOf(painted, width, height);
  // Where each fill reads from: the picture with the fills before it.
  const [work, workContext] =
    parts.length > 1 ? createCanvas(width, height) : [null, null];
  workContext?.drawImage(source, 0, 0);
  for (const { box, label } of parts) {
    const room = Math.ceil(
      Math.max(box.width, box.height) * (byModel ? MODEL_AROUND : props.around),
    );
    const around = byModel
      ? squareAround(box, room, width, height)
      : {
          x: box.x - room,
          y: box.y - room,
          width: box.width + 2 * room,
          height: box.height + 2 * room,
        };
    const area = clipBox(
      // Only where painted: reaching to it, however far.
      props.sampling === 'include' && paintedBox
        ? union(around, paintedBox)
        : around,
      width,
      height,
    );
    if (!area) continue;
    const [crop, cropContext] = createCanvas(area.width, area.height);
    cropContext.drawImage(work ?? source, -area.x, -area.y);
    const picture = cropContext.getImageData(0, 0, area.width, area.height);
    const own = new Uint8Array(area.width * area.height);
    const avoid = painted ? new Uint8Array(own.length) : undefined;
    const keepOut = props.sampling === 'include' ? 0 : 1;
    for (let y = 0; y < area.height; y++) {
      const from: number = (y + area.y) * width + area.x;
      for (let x = 0; x < area.width; x++) {
        const at = from + x;
        own[y * area.width + x] =
          hole[at] && (!regions || regions.labels[at] === label) ? 1 : 0;
        if (avoid && painted?.[at] === keepOut) avoid[y * area.width + x] = 1;
      }
    }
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

/** Where brush strokes (0–1, sizes in % of the short side) paint: 1, else 0. */
function paintedArea(
  strokes: Parameters<typeof paintStrokes>[1],
  width: number,
  height: number,
): Uint8Array {
  const [canvas, context] = createCanvas(width, height);
  paintStrokes(context, strokes, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  canvas.width = 0;
  const painted = new Uint8Array(width * height);
  for (let i = 0; i < painted.length; i++) {
    painted[i] = data[i * 4 + 3] > 127 ? 1 : 0;
  }
  return painted;
}

type Box = { x: number; y: number; width: number; height: number };

/** The box holding both. */
function union(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/**
 * A square around the hole, `room` past its longer side, moved (not cut)
 * to stay on the picture where it can: the model sees a square, so the
 * picture isn't stretched on the way in.
 */
function squareAround(
  bounds: { x: number; y: number; width: number; height: number },
  room: number,
  width: number,
  height: number,
) {
  const side = Math.max(bounds.width, bounds.height) + 2 * room;
  const place = (start: number, length: number, most: number) =>
    Math.max(0, Math.min(most - side, start + length / 2 - side / 2));
  return {
    x: Math.round(place(bounds.x, bounds.width, width)),
    y: Math.round(place(bounds.y, bounds.height, height)),
    width: side,
    height: side,
  };
}
