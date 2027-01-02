import { createCanvas } from '../../render/canvas';
import { paintStrokes } from '../../render/mask/mask-shapes';
import { longPieces } from '../../retouch/long-pieces';
import { boundsOf, clipBox, type PixelBox } from '../../retouch/pixels';
import { holeRegions } from '../../retouch/regions';
import type { PropsOf } from '../../schema';
import {
  modelLooks,
  photoLooks,
  reflectionLooks,
  smoothLooks,
  textureLooks,
} from './looks';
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
type Props = Pick<
  PropsOf<typeof inpaint.props>,
  'fill' | 'around' | 'sampling' | 'samplingStrokes'
> & { pieces?: boolean };

/**
 * A part of the hole to fill: the area it is filled from, which of its
 * pixels to fill (all inside `box`, on the picture), which more of them
 * aren't filled yet, for the model not to see (`hole`: those and its own),
 * and which not to sample.
 */
export type FillPart = {
  area: PixelBox;
  box: PixelBox;
  own: Uint8Array;
  hole?: Uint8Array;
  avoid?: Uint8Array;
};

/** Where the mask's alpha (0–255, a value a pixel, bytes or unrounded) is filled: 1s. */
export function holeOfAlpha(alpha: ArrayLike<number>): Uint8Array {
  const hole = new Uint8Array(alpha.length);
  for (let i = 0; i < hole.length; i++) hole[i] = alpha[i] > FILLED ? 1 : 0;
  return hole;
}

/**
 * The box round the hole (1 = fill) on a `width`-wide picture, looked for
 * only in `within` (every pixel of it is there); null for none.
 */
function boundsWithin(
  hole: Uint8Array,
  width: number,
  within: PixelBox,
): PixelBox | null {
  const part = new Uint8Array(within.width * within.height);
  for (let y = 0; y < within.height; y++) {
    const from = (y + within.y) * width + within.x;
    part.set(hole.subarray(from, from + within.width), y * within.width);
  }
  const box = boundsOf(part, within.width, within.height);
  return box && { ...box, x: box.x + within.x, y: box.y + within.y };
}

/**
 * The parts of `hole` (1 = fill) on a `width` × `height` picture, in the
 * order they are filled: the model fills each separate thing from what is
 * round it, at its own size (a long thin one in `pieces`: `longPieces`);
 * so do the smooth one and another photo; the texture fill fills the whole hole at once. None when there is no
 * hole; too large a hole is refused. With `within` (a box every pixel of
 * the hole is in), only it is looked at.
 */
export function fillParts(
  hole: Uint8Array,
  width: number,
  height: number,
  props: Props,
  within?: PixelBox,
): FillPart[] {
  const bounds = within
    ? boundsWithin(hole, width, within)
    : boundsOf(hole, width, height);
  if (!bounds) return [];
  let count = 0;
  for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
    const row = y * width;
    for (let i = row + bounds.x; i < row + bounds.x + bounds.width; i++) {
      count += hole[i];
    }
  }
  // What is there stays, less the reflection: nothing is made of the rest.
  if (props.fill !== 'reflection' && count > width * height * MOST) {
    throw new Error(
      'The area to fill is too large. Fill at most half the picture.',
    );
  }
  const byModel = props.fill === 'model';
  const byPhoto = props.fill === 'photo';
  const things =
    props.fill !== 'texture' ? holeRegions(hole, width, height) : null;
  const cut =
    things && byModel && props.pieces
      ? longPieces(things, width, height)
      : null;
  const regions = cut ?? things;
  const parts = regions
    ? regions.boxes.map((box, i) => ({ box, label: i + 1 }))
    : [{ box: bounds, label: 0 }];
  // Photoshop's sampling area: where the texture fill may take texture.
  const painted =
    props.fill === 'texture' &&
    props.sampling !== 'auto' &&
    props.samplingStrokes.length
      ? paintedArea(props.samplingStrokes, width, height)
      : null;
  const paintedBox = painted && boundsOf(painted, width, height);
  const out: FillPart[] = [];
  for (const { box, label } of parts) {
    const around = looksOf(props, box, width, height);
    const area = clipBox(
      // Only where painted: reaching to it, however far.
      props.sampling === 'include' && paintedBox
        ? union(around, paintedBox)
        : around,
      width,
      height,
    );
    if (!area) continue;
    const own = new Uint8Array(area.width * area.height);
    // Another shot is laid right by what isn't in any hole.
    const last =
      cut?.last[label - 1] ?? (byPhoto && regions ? parts.length : label);
    const unseen = last > label ? new Uint8Array(own.length) : undefined;
    const avoid = painted ? new Uint8Array(own.length) : undefined;
    const keepOut = props.sampling === 'include' ? 0 : 1;
    for (let y = 0; y < area.height; y++) {
      const from: number = (y + area.y) * width + area.x;
      for (let x = 0; x < area.width; x++) {
        const at = from + x;
        own[y * area.width + x] =
          hole[at] && (!regions || regions.labels[at] === label) ? 1 : 0;
        if (unseen && regions) {
          const of = regions.labels[at];
          unseen[y * area.width + x] = of >= label && of <= last ? 1 : 0;
        }
        if (avoid && painted?.[at] === keepOut) avoid[y * area.width + x] = 1;
      }
    }
    out.push({ area, box, own, hole: unseen, avoid });
  }
  return out;
}

/** What of the picture a part whose box is `box` is filled from. */
function looksOf(
  { fill, around }: Props,
  box: PixelBox,
  width: number,
  height: number,
): PixelBox {
  switch (fill) {
    case 'model':
      return modelLooks(box, width, height);
    case 'smooth':
      return smoothLooks(box);
    case 'photo':
      return photoLooks(box);
    case 'reflection':
      return reflectionLooks(box);
    default:
      return textureLooks(box, around);
  }
}

/** The parts the erase model fills of a hole that lies in `within`, a thing moved away. */
export const modelParts = (
  hole: Uint8Array,
  width: number,
  height: number,
  within: PixelBox,
): FillPart[] =>
  fillParts(
    hole,
    width,
    height,
    { fill: 'model', around: 2, sampling: 'auto', samplingStrokes: [] },
    within,
  );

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
