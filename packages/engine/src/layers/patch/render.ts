// Worker only.
import { placementBox } from '../../core/place/geometry';
import { isDistorted, placeContext } from '../../core/place/placement';
import type { Within } from '../../render/blur';
import { createCanvas } from '../../render/canvas';
import { type MaskValues, maskWithin } from '../../render/mask/mask';
import { drawPlaced } from '../../render/placed';
import { reachesPast, readPast } from '../../render/screen/past-edges';
import {
  canvasOf,
  landedIn,
  samplePicture,
} from '../../render/strokes/retouch';
import { pictureKey, strokeKeys } from '../../render/strokes/stroke-cache';
import { keepCanvas, resumedCanvas } from '../../render/strokes/stroke-canvas';
import { withSmoothed } from '../../retouch/copied-through';
import { healPatch } from '../../retouch/membrane';
import {
  type AreaIn,
  cropOf,
  filledBox,
  landedBox,
  patchPlan,
  throughAlpha,
} from '../../retouch/patch-area';
import {
  boundsOf,
  mixed,
  type PixelBox,
  type Pixels,
} from '../../retouch/pixels';
import {
  type PixelPoint,
  readAt,
  sourcesBox,
  sourcesIn,
} from '../../retouch/plane';
import type { PropsOf } from '../../schema';
import { nearColors, recolored } from '../../selection/decontaminate';
import type { LayerRenderer, RenderContext } from '../define';
import {
  FILLING,
  filledFromAround,
  fillHoles,
  percentOf,
  rest,
} from '../inpaint/fill';
import { modelParts } from '../inpaint/parts';
import type { patch } from './spec';
import { sheetOf } from './whole';

type Props = PropsOf<typeof patch.props>;

/** What is drawn on a picture, one over another, at whole pixels. */
type Drawn = readonly (readonly [
  image: CanvasImageSource,
  x: number,
  y: number,
])[];

/** A box of what is drawn, its pixels (clear where there is nothing). */
function read(drawn: Drawn, box: PixelBox): Pixels {
  const [canvas, ctx] = createCanvas(box.width, box.height);
  for (const [image, x, y] of drawn) ctx.drawImage(image, x - box.x, y - box.y);
  const { data } = ctx.getImageData(0, 0, box.width, box.height);
  canvas.width = 0;
  return { width: box.width, height: box.height, data };
}

/** Rows of a mask read at a time. */
const BAND = 512;

/** The part of a mask that isn't clear, at (`x`, `y`) of the picture; null when all of it is. */
function areaOfMask(
  { canvas, box: seen }: Within,
  { x, y } = { x: 0, y: 0 },
): AreaIn<Uint8Array> | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available.');
  const { width, height } = seen;
  if (!width) return null;
  const bands: { top: number; box: PixelBox; alpha: Uint8Array }[] = [];
  for (let top = 0; top < height; top += BAND) {
    const rows = Math.min(BAND, height - top);
    const { data } = ctx.getImageData(seen.x, seen.y + top, width, rows);
    const alpha = new Uint8Array(width * rows);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    const box = boundsOf(alpha, width, rows);
    if (box) bands.push({ top, box, alpha: cropOf(alpha, width, box) });
  }
  if (!bands.length) return null;
  const left = Math.min(...bands.map(({ box }) => box.x));
  const right = Math.max(...bands.map(({ box }) => box.x + box.width));
  const first = bands[0];
  const last = bands[bands.length - 1];
  const start = first.top + first.box.y;
  const box: PixelBox = {
    x: left,
    y: start,
    width: right - left,
    height: last.top + last.box.y + last.box.height - start,
  };
  const alpha = new Uint8Array(box.width * box.height);
  for (const { top, box: on, alpha: part } of bands) {
    for (let row = 0; row < on.height; row++) {
      alpha.set(
        part.subarray(row * on.width, (row + 1) * on.width),
        (top + on.y + row - start) * box.width + on.x - left,
      );
    }
  }
  return {
    alpha,
    box: { ...box, x: left + seen.x + x, y: start + seen.y + y },
  };
}

/** What is patched, moved or copied: the mask, or all of it where a crop cut some off. */
async function areaOf(
  input: ImageBitmap,
  props: Props,
  context: RenderContext,
): Promise<AreaIn<Uint8Array> | null> {
  const { status, layer: clip, asset, asker } = context;
  const values = props as unknown as MaskValues;
  const sheet =
    props.mode !== 'patch' && (context.uncropped ?? context.beyond)
      ? sheetOf(props)
      : null;
  if (!sheet) {
    const mask = await maskWithin(
      values,
      input,
      status,
      { clip, asset },
      asker,
    );
    return mask && areaOfMask(mask);
  }
  const x = Math.round(sheet.box.x * input.width);
  const y = Math.round(sheet.box.y * input.height);
  const [blank] = createCanvas(
    Math.max(1, Math.round(sheet.box.width * input.width)),
    Math.max(1, Math.round(sheet.box.height * input.height)),
  );
  const on = blank.transferToImageBitmap();
  // Its soft edge is a share of the picture's shorter side, not the sheet's.
  const soft =
    (values.maskFeather * Math.min(input.width, input.height)) /
    Math.min(on.width, on.height);
  try {
    const mask = await maskWithin(
      { ...values, maskSelection: sheet.area, maskFeather: soft },
      on,
      status,
      { clip, asset },
      asker,
    );
    return mask && areaOfMask(mask, { x, y });
  } finally {
    on.close();
  }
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
    ? readAt(read([[picture, 0, 0]], from), from, sources, box)
    : {
        width: box.width,
        height: box.height,
        data: new Uint8ClampedArray(box.width * box.height * 4),
      };
}

/** The pixels of another picture brought to `box`, where they lie on this one; clear past them. */
async function brought(
  props: Props,
  box: PixelBox,
  input: ImageBitmap,
  context: RenderContext,
): Promise<Pixels> {
  const pixels = await context.asset(props.asset);
  if (!pixels) throw new Error('What was put here is missing.');
  if (isDistorted(props.lies)) {
    return read([[drawPlaced(pixels, props.lies, input), 0, 0]], box);
  }
  const [canvas, ctx] = createCanvas(box.width, box.height);
  const { width, height } = placementBox(props.lies, input);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(-box.x, -box.y);
  placeContext(ctx, props.lies, input);
  ctx.drawImage(pixels, -width / 2, -height / 2, width, height);
  const { data } = ctx.getImageData(0, 0, box.width, box.height);
  canvas.width = 0;
  return { width: box.width, height: box.height, data };
}

const fringeOf = (props: Props) =>
  Number((props as unknown as Record<string, unknown>).maskDecontaminate) || 0;

/** What is being done while where it was is filled. */
const LEFT = 'Filling where it was…';

/** An area told from any other by all of it. */
function saidOf(alpha: Uint8Array): string {
  let [a, b] = [0x811c9dc5, 0x9747b28c];
  for (let i = 0; i < alpha.length; i++) {
    if (!alpha[i]) continue;
    a = Math.imul(a ^ (i + alpha[i]), 0x01000193);
    b = Math.imul(b ^ (i * 31 + alpha[i]), 0x5bd1e995);
    b ^= b >>> 15;
  }
  return `${a} ${b}`;
}

/** Fills where the area was, as if nothing were put anywhere: what is drawn there, and where. */
async function filled(
  picture: CanvasImageSource,
  area: AreaIn<Uint8Array>,
  props: Props,
  input: ImageBitmap,
  context: RenderContext,
): Promise<Drawn> {
  const { width, height } = input;
  const spare = (props.spare / 100) * Math.min(width, height);
  // The model looks round each part of it itself.
  const around = props.fill === 'model' ? 0 : undefined;
  const moved = filledBox(area, { width, height }, spare, around);
  if (!moved) return [];
  const { hole, shown, box } = moved;
  // The color its rim loses is nothing of where it was.
  const left = {
    kind: 'patch',
    props: { ...props, maskDecontaminate: 0 },
    more: [props.spare],
  };
  if (props.fill !== 'model') {
    // The same however far and however large it goes: filled once. What a
    // model answered is kept by itself.
    const keys = strokeKeys(
      `left ${width}x${height}`,
      [[box, saidOf(shown), props.seed, props.sample]],
      () => `${pictureKey(input)} ${pictureKey(context.under)}`,
    );
    const kept = resumedCanvas<null>(keys, box.width, box.height);
    if (kept.done) return [[kept.canvas, box.x, box.y]];
    context.status(LEFT);
    const made = await filledFromAround(
      read([[picture, 0, 0]], box),
      hole,
      { seed: props.seed },
      context,
      percentOf(context, LEFT),
      { holes: left, on: { width, height } },
    );
    const canvas = canvasOf(throughAlpha(made, shown));
    await keepCanvas(keys, null, canvas, null);
    return [[canvas, box.x, box.y]];
  }
  const all = new Uint8Array(width * height);
  for (let y = 0; y < box.height; y++) {
    all.set(
      hole.subarray(y * box.width, (y + 1) * box.width),
      (y + box.y) * width + box.x,
    );
  }
  await rest(context);
  const parts = modelParts(all, width, height, box);
  context.status(FILLING);
  const [canvas, ctx] = createCanvas(box.width, box.height);
  await fillHoles(
    picture,
    parts,
    { width, height },
    {
      fill: 'model',
      seed: props.seed,
      texture: props.detail / 100,
      holes: left,
    },
    context,
    (piece, x, y) => ctx.drawImage(piece, x - box.x, y - box.y),
  );
  // Only as much of it as shows.
  const [alpha, alphaContext] = createCanvas(box.width, box.height);
  const image = alphaContext.createImageData(box.width, box.height);
  for (let i = 0; i < shown.length; i++) image.data[i * 4 + 3] = shown[i];
  alphaContext.putImageData(image, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(alpha, 0, 0);
  return [[canvas, box.x, box.y]];
}

export const renderPatch: LayerRenderer<typeof patch.props> = async (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  const [out, outContext] = createCanvas(width, height);
  const area = await areaOf(input, props, context);
  if (!area) return out;
  const { landing, take, mover, turning } = patchPlan(
    area,
    width,
    height,
    props,
  );
  const picture = samplePicture(input, props.sample, context);
  // What the landed patch meets: the picture, filled where it was moved from.
  const left =
    props.mode === 'move'
      ? await filled(picture, area, props, input, context)
      : [];
  for (const [image, x, y] of left) outContext.drawImage(image, x, y);
  const landed = landedBox(landing, width, height);
  if (!landed) return out;
  const { hole, alpha, box } = landed;
  /** The picture as it is, and what a crop cut off it. */
  const beyond = context.uncropped ?? context.beyond;
  const seen = async (from: PixelBox) =>
    reachesPast(from, width, height)
      ? readPast(
          from,
          width,
          height,
          (ctx) => ctx.drawImage(picture, 0, 0),
          beyond,
          context.uncropped ? undefined : context.beyond?.through,
        )
      : read([[picture, 0, 0]], from);
  const lifted = turning && withSmoothed(area.box, turning);
  const source = props.asset
    ? await brought(props, box, input, context)
    : lifted
      ? landedIn(await seen(lifted), lifted, box, turning)
      : mover
        ? alongPlane(picture, box, mover, width, height)
        : await seen({ ...box, x: box.x + take.dx, y: box.y + take.dy });
  // Its soft rim has some of what was behind it: the color inside instead.
  const fringe = props.mode === 'patch' ? 0 : fringeOf(props);
  if (fringe > 0) {
    const short = Math.min(width, height);
    const near = nearColors(source.data, alpha, box.width, box.height, short);
    recolored(source.data, alpha, near, fringe);
  }
  const made =
    props.adapt === 'copy' || props.match <= 0
      ? source
      : mixed(
          source,
          healPatch(read([[picture, 0, 0], ...left], box), source, hole),
          props.match / 100,
        );
  // Only the patch, fading in at the mask's soft edge.
  outContext.drawImage(canvasOf(throughAlpha(made, alpha)), box.x, box.y);
  return out;
};
