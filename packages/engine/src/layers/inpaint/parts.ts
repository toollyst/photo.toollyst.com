import { createCanvas } from '../../render/canvas';
import { paintStrokes } from '../../render/mask/mask-shapes';
import {
  boundsOf,
  clipBox,
  type PixelBox,
  valuesIn,
} from '../../retouch/pixels';
import { holeRegions } from '../../retouch/regions';
import { strokeBounds } from '../../retouch/strokes';
import type { PropsOf } from '../../schema';
import type { inpaint } from './spec';

/*
 * Worker only. What Content-Aware Fill and Remove fill, for both engines:
 * the hole (the layer's mask), its parts, and the area round each part it
 * is filled from, with what of that area to fill and what not to sample.
 * Each engine reads, fills and lays the parts its own way.
 */

/**
 * Mask alpha (0–255) above which a pixel is filled. The soft edge past it
 * is filled too and then shows the fill fading into the photo.
 */
export const FILLED = 4;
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

type Props = Pick<
  PropsOf<typeof inpaint.props>,
  'fill' | 'around' | 'sampling' | 'samplingStrokes'
>;

/**
 * A part of the hole to fill: the area it is filled from, which of its
 * pixels to fill (all inside `box`, on the picture), and which not to
 * sample.
 */
export type FillPart = {
  area: PixelBox;
  box: PixelBox;
  own: Uint8Array;
  avoid?: Uint8Array;
};

/** Where the mask's alpha (0–255, a value a pixel, bytes or unrounded) is filled: 1s. */
export function holeOfAlpha(alpha: ArrayLike<number>): Uint8Array {
  const hole = new Uint8Array(alpha.length);
  for (let i = 0; i < hole.length; i++) hole[i] = alpha[i] > FILLED ? 1 : 0;
  return hole;
}

/**
 * The box round the hole (1 = fill, over `within`) on the picture and how
 * many pixels it has; null for none. One pass over the rows, nothing copied.
 */
function holeIn(
  hole: Uint8Array,
  within: PixelBox,
): { bounds: PixelBox; count: number } | null {
  let left = within.width;
  let top = -1;
  let right = -1;
  let bottom = -1;
  let count = 0;
  for (let y = 0; y < within.height; y++) {
    const row = y * within.width;
    let first = -1;
    let last = -1;
    for (let x = 0; x < within.width; x++) {
      if (!hole[row + x]) continue;
      if (first < 0) first = x;
      last = x;
      count++;
    }
    if (first < 0) continue;
    if (top < 0) top = y;
    bottom = y;
    if (first < left) left = first;
    if (last > right) right = last;
  }
  return top < 0
    ? null
    : {
        bounds: {
          x: within.x + left,
          y: within.y + top,
          width: right - left + 1,
          height: bottom - top + 1,
        },
        count,
      };
}

/**
 * The parts of `hole` (1 = fill) on a `width` × `height` picture, in the
 * order they are filled: the model fills each separate thing from what is
 * round it, at its own size; the texture fill fills the whole hole at
 * once. None when there is no hole; too large a hole is refused. `within`:
 * the box `hole` is of (all of the picture unless given), all of the hole
 * in it.
 */
export function fillParts(
  hole: Uint8Array,
  width: number,
  height: number,
  props: Props,
  within: PixelBox = { x: 0, y: 0, width, height },
): FillPart[] {
  const found = holeIn(hole, within);
  if (!found) return [];
  const { bounds, count } = found;
  if (count > width * height * MOST) {
    throw new Error(
      'The area to fill is too large. Fill at most half the picture.',
    );
  }
  const byModel = props.fill === 'model';
  const regions = byModel
    ? holeRegions(hole, within.width, within.height)
    : null;
  const parts = regions
    ? regions.boxes.map(({ x, y, ...size }, i) => ({
        box: { x: x + within.x, y: y + within.y, ...size },
        label: i + 1,
      }))
    : [{ box: bounds, label: 0 }];
  // Photoshop's sampling area: where the texture fill may take texture.
  const sampled =
    !byModel && props.sampling !== 'auto' && props.samplingStrokes.length > 0;
  const painted = sampled
    ? paintedArea(props.samplingStrokes, width, height)
    : null;
  const tight =
    painted && boundsOf(painted.bits, painted.box.width, painted.box.height);
  const paintedBox = painted &&
    tight && {
      ...tight,
      x: tight.x + painted.box.x,
      y: tight.y + painted.box.y,
    };
  const out: FillPart[] = [];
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
    const own = regions
      ? new Uint8Array(area.width * area.height)
      : valuesIn({ box: within, values: hole }, area);
    if (regions) {
      // Its own pixels of the hole, all of them in its box.
      for (let y = box.y; y < box.y + box.height; y++) {
        const row = (y - within.y) * within.width - within.x;
        const to = (y - area.y) * area.width - area.x;
        for (let x = box.x; x < box.x + box.width; x++) {
          if (regions.labels[row + x] === label) own[to + x] = 1;
        }
      }
    }
    const avoid = sampled ? avoidIn(painted, area, props.sampling) : undefined;
    out.push({ area, box, own, avoid });
  }
  return out;
}

/**
 * Where a `width` × `height` hole (1 = fill) is on a `size` × `size` copy
 * of it: every cell whose square touches a pixel of it, so nothing removed
 * bleeds back in from the edge (the GPU engine's; the 8-bit one asks the
 * canvas's smoothing how far it reaches).
 */
export function holeOnSquare(
  hole: Uint8Array,
  width: number,
  height: number,
  size: number,
): Float32Array {
  // How many hole pixels are above and left of each corner.
  const sums = new Uint32Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += hole[y * width + x];
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row;
    }
  }
  /** The first and one past the last pixel a cell's span [i, i + 1) × `step` touches. */
  const span = (i: number, step: number, length: number) => [
    Math.min(length - 1, Math.floor(i * step)),
    Math.max(
      Math.floor(i * step) + 1,
      Math.min(length, Math.ceil((i + 1) * step)),
    ),
  ];
  const sx = width / size;
  const sy = height / size;
  const out = new Float32Array(size * size);
  for (let j = 0; j < size; j++) {
    const [y0, y1] = span(j, sy, height);
    for (let i = 0; i < size; i++) {
      const [x0, x1] = span(i, sx, width);
      const inside =
        sums[y1 * (width + 1) + x1] -
        sums[y0 * (width + 1) + x1] -
        sums[y1 * (width + 1) + x0] +
        sums[y0 * (width + 1) + x0];
      out[j * size + i] = inside > 0 ? 1 : 0;
    }
  }
  return out;
}

/** Where strokes paint (1s) in `box` of the picture; past it nothing is. */
type Painted = { box: PixelBox; bits: Uint8Array };

/**
 * Where brush strokes (0–1, sizes in % of the short side) paint on a
 * `width` × `height` picture: drawn whole, read only in the box they can
 * touch (`strokeBounds`); null when that is off the picture.
 */
function paintedArea(
  strokes: Parameters<typeof paintStrokes>[1],
  width: number,
  height: number,
): Painted | null {
  let reach: PixelBox | null = null;
  for (const stroke of strokes) {
    if (stroke.erase) continue;
    const bounds = strokeBounds(stroke, width, height);
    reach = reach ? union(reach, bounds) : bounds;
  }
  const box = reach && clipBox(reach, width, height);
  if (!box) return null;
  const [canvas, context] = createCanvas(width, height);
  paintStrokes(context, strokes, width, height);
  const { data } = context.getImageData(box.x, box.y, box.width, box.height);
  canvas.width = 0;
  const bits = new Uint8Array(box.width * box.height);
  for (let i = 0; i < bits.length; i++) {
    bits[i] = data[i * 4 + 3] > 127 ? 1 : 0;
  }
  return { box, bits };
}

/**
 * What of `area` the fill must not sample: what is not painted when only
 * the painted may be (`include`), else what is.
 */
function avoidIn(
  painted: Painted | null,
  area: PixelBox,
  sampling: Props['sampling'],
): Uint8Array {
  const avoid = new Uint8Array(area.width * area.height);
  const include = sampling === 'include';
  if (include) avoid.fill(1);
  if (!painted) return avoid;
  // Only where it is painted, in the area.
  const { box, bits } = painted;
  const left = Math.max(area.x, box.x);
  const right = Math.min(area.x + area.width, box.x + box.width);
  const bottom = Math.min(area.y + area.height, box.y + box.height);
  for (let y = Math.max(area.y, box.y); y < bottom; y++) {
    const from = (y - box.y) * box.width - box.x;
    const to = (y - area.y) * area.width - area.x;
    for (let x = left; x < right; x++) {
      if (bits[from + x]) avoid[to + x] = include ? 0 : 1;
    }
  }
  return avoid;
}

/** The box holding both. */
function union(a: PixelBox, b: PixelBox): PixelBox {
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
  bounds: PixelBox,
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
