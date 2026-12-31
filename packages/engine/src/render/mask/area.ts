import {
  type Area,
  type AreaEdge,
  type AreaShape,
  areaAssets,
  areaName,
  changeLooks,
  isAreaKept,
  isOver,
  type Over,
  type Sampled,
  strokesLook,
} from '../../core/area/area';
import {
  areaMatrixFrom,
  areaMatrixPixels,
  movedFrom,
} from '../../core/area/area-transform';
import { pathExtent } from '../../core/path/vector-path';
import { mapped } from '../../core/pixels/mapped';
import type { Rect, Size } from '../../core/types';
import { cachedSubjectMask, maskCanvas } from '../../layers/cutout/segment';
import { subjectAlpha } from '../../layers/cutout/subject-alpha';
import type { RenderContext } from '../../layers/define';
import { calculate } from '../../selection/calculations';
import { depthRange } from '../../selection/depth';
import { type EdgeWork, softened } from '../../selection/edging/edged';
import { noiseTable, type PhotoNoise } from '../../selection/edging/noise';
import type { MaskPart } from '../../selection/edging/plane';
import { edgeInPixels, featherInPixels } from '../../selection/edging/seen-at';
import { focusArea } from '../../selection/focus';
import {
  border,
  contract,
  expand,
  similar,
  smooth,
} from '../../selection/modify';
import {
  answerOf,
  maskOnGrid,
  strokeAsk,
  thingsSeen,
  underStroke,
} from '../../selection/objects';
import { peopleMask, personIn } from '../../selection/people';
import { quickSelect } from '../../selection/quick';
import { colorRange } from '../../selection/range';
import { refineEdge } from '../../selection/refine';
import { type Laid, laidUnder } from '../../selection/spread/lay';
import { changeWithin } from '../../selection/within';
import type { Alpha } from '../../style/alpha';
import { assetPixels, isAssetHere } from '../assets';
import { NOT_WANTED, taken } from '../breath';
import { letGoOf } from '../cache';
import { createCanvas } from '../canvas';
import { APART, type Asker, lookingAt, SELECTED } from '../models/answering';
import {
  paintMaskStrokes,
  pixelsSeen,
  strokesSeeing,
} from '../models/auto-mask';
import { cachedDepth } from '../models/depth';
import { hairIn } from '../models/hair';
import {
  cachedObjectAt,
  cachedObjectMask,
  cachedObjectUnder,
} from '../models/objects';
import { cachedPeople } from '../models/people';
import { cachedSkyMask } from '../models/sky';
import type {
  AreaDraw,
  AreaModifyJob,
  AreaShapeJob,
  KnownEdge,
  PaintedEdge,
  SampledJob,
  StepJob,
} from '../protocol';
import { rubbed, spreading } from '../strokes/area-rub';
import { keepStrokes, strokesKept } from '../strokes/edge-strokes';
import { pictureKey, strokeKeys } from '../strokes/stroke-cache';
import { keepCanvas, resumedCanvas } from '../strokes/stroke-canvas';
import {
  boxReader,
  type EdgeJob,
  edgeName,
  edges,
  laidReader,
  lookName,
  newEdgeWork,
  noiseIn,
  paintedOf,
} from './area-edge';
import { maskBytes } from './mask-bytes';
import {
  fillBox,
  fillLinear,
  fillPath,
  fillRadial,
  softenAndInvert,
} from './mask-shapes';
import { selectColor } from './select-color';

/*
 * Worker only. An area selection drawn as a mask over its picture: each
 * shape on a canvas of its own, folded in order (add over, subtract out,
 * intersect in), changed as Select › Modify and Select and Mask change it,
 * then softened and inverted as masks are. The pixel work is the pure
 * `selection/` modules'.
 */

const FOLD: Record<string, GlobalCompositeOperation> = {
  add: 'source-over',
  subtract: 'destination-out',
  intersect: 'destination-in',
};

/** Quick Selection works on a copy at most this many pixels across. */
const QUICK_SIDE = 1024;

export type AreaSources = {
  /** Steps drawn alone on a clear picture the size of `picture`; the caller's to close. */
  layer(jobs: StepJob[]): Promise<ImageBitmap | null>;
  /** The result of the photo's first steps, read while `use` runs. */
  under<T>(
    jobs: StepJob[],
    use: (pixels: ImageBitmap) => Promise<T>,
  ): Promise<T>;
  /** In a layer's live mask, what the layer draws, alone: kept by the caller. */
  own?: ImageBitmap;
  /** In the live mask of what is on a layer, what is under that layer: kept by the caller. The picture is its own then. */
  below?: ImageBitmap | null;
  /**
   * In a layer's live mask, another layer drawn alone, as the step carries
   * it (`MaskSources.clip`): the caller's to close; null when it is missing.
   */
  clip?(id: string): Promise<ImageBitmap | null>;
  /** Who asks a model of what its shapes look at (`answering.ts`): the layer whose live mask it is, or none (`selecting`). */
  asker?: Asker;
  /** Who asks for a layer of the photo (`CutBy`). */
  askerFor?(step: string): Asker;
  status: RenderContext['status'];
  /**
   * The name of the picture it is on: by it, what is worked out of an edge
   * is kept for the next time (`area-edge.ts`). Nothing is, left out.
   */
  picture?: string;
  /** The same where `picture` is left out: what strokes took of it is kept all the same (`area-rub.ts`). */
  rubbed?: string;
  /** What the last stroke of these parts took, when it was found under the hand (`GivenRubs`). */
  given?(
    parts: AreaDraw['parts'],
  ): Promise<Laid | null | undefined> | undefined;
  /** Whether it is still wanted: work on an edge is left when it isn't. */
  live?(): boolean;
  /** How much of what an edge is found again in is only noise, kept; left out: it is read each time. */
  noise?(job: EdgeJob, pixels: ImageBitmap): Promise<PhotoNoise>;
  /** How many strokes on its edge were found again, of how many it takes; of hair looked for last, how many percent. */
  finding?(found: number, of: number): void;
};

/** A live mask that reads a layer it cannot find is the step's error, never a mask left out. */
export const MISSING_AREA_LAYER = 'A layer this mask’s area reads is missing.';

/** Another layer drawn alone for a live mask (`AreaSources.clip`): the caller's to close. */
async function clipped(sources: AreaSources, id: string): Promise<ImageBitmap> {
  const drawn = (await sources.clip?.(id)) ?? null;
  if (!drawn) throw new Error(MISSING_AREA_LAYER);
  return drawn;
}

/** Runs `use` on what a shape or change looks at (`SampledJob`), with who asks a model of that. */
async function sampled<T>(
  shape: SampledJob,
  picture: ImageBitmap,
  sources: AreaSources,
  use: (pixels: ImageBitmap, asker?: Asker) => Promise<T>,
): Promise<T> {
  const { asker } = sources;
  if (shape.own && sources.own) {
    return use(sources.own, asker && lookingAt(asker, asker.own ?? APART));
  }
  if (shape.under) {
    return sources.under(shape.under, (pixels) => use(pixels, asker));
  }
  const alone = shape.clip
    ? await clipped(sources, shape.clip)
    : shape.jobs
      ? await sources.layer(shape.jobs)
      : null;
  try {
    return await use(
      alone ?? picture,
      shape.clip ? lookingAt(asker, { saw: 'layer', of: shape.clip }) : asker,
    );
  } finally {
    if (alone) letGoOf(alone);
  }
}

/** The RGBA of what it looks at, `width` × `height`. */
async function pixelsOf(
  shape: SampledJob,
  picture: ImageBitmap,
  sources: AreaSources,
  width = picture.width,
  height = picture.height,
): Promise<Uint8ClampedArray> {
  const [, context] = createCanvas(width, height);
  await sampled(shape, picture, sources, async (pixels) => {
    context.drawImage(pixels, 0, 0, width, height);
  });
  return context.getImageData(0, 0, width, height).data;
}

/** A canvas's alpha as one byte a pixel. */
function alphaOf(canvas: OffscreenCanvas): Alpha {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  const { width, height } = canvas;
  const { data } = context.getImageData(0, 0, width, height);
  const alpha = new Uint8ClampedArray(width * height);
  for (let p = 0; p < alpha.length; p++) alpha[p] = data[p * 4 + 3];
  return { data: alpha, width, height };
}

/** One byte a pixel as a black mask canvas. */
export function canvasOf({ data, width, height }: Mask): OffscreenCanvas {
  const [canvas, context] = createCanvas(width, height);
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < data.length; p++) rgba[p * 4 + 3] = data[p];
  context.putImageData(new ImageData(rgba, width, height), 0, 0);
  return canvas;
}

/** The whole picture, in its 0–1 units. */
const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/**
 * A grid over the picture, or over the part of it `at` (0–1 units, it may
 * reach past the edges), likelihoods 0–1 or bytes, as a mask canvas the
 * picture's size, smoothly scaled; nothing outside `at`.
 */
function gridCanvas(
  grid: {
    width: number;
    height: number;
    data: Float32Array | Uint8ClampedArray;
  },
  width: number,
  height: number,
  at: Rect = WHOLE,
): OffscreenCanvas {
  const data =
    grid.data instanceof Uint8ClampedArray
      ? grid.data
      : mapped(new Uint8ClampedArray(grid.data.length), grid.data, (value) =>
          Math.round(value * 255),
        );
  const [canvas, context] = createCanvas(width, height);
  drawGrid(
    context,
    { ...grid, data },
    {
      x: at.x * width,
      y: at.y * height,
      width: at.width * width,
      height: at.height * height,
    },
  );
  return canvas;
}

/** Draws a grid of bytes over a box, smoothly scaled: what is selected by a model's answer, and what is painted before it is. */
export function drawGrid(
  context: OffscreenCanvasRenderingContext2D,
  grid: Alpha,
  { x, y, width, height }: Rect,
) {
  context.imageSmoothingQuality = 'high';
  context.drawImage(canvasOf(grid), x, y, width, height);
}

/** A shape drawn without a smooth edge: each pixel in `within` (0–1) all in, from half on, or all out. */
function harden(context: OffscreenCanvasRenderingContext2D, within: Rect) {
  const { width, height } = context.canvas;
  const x = Math.max(0, Math.floor(within.x * width) - 1);
  const y = Math.max(0, Math.floor(within.y * height) - 1);
  const w =
    Math.min(width, Math.ceil((within.x + within.width) * width) + 1) - x;
  const h =
    Math.min(height, Math.ceil((within.y + within.height) * height) + 1) - y;
  if (w <= 0 || h <= 0) return;
  const pixels = context.getImageData(x, y, w, h);
  const { data } = pixels;
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] >= 128 ? 255 : 0;
  context.putImageData(pixels, x, y);
}

/** Whether a point (0–1) is on the picture. */
const isOn = ({ x, y }: { x: number; y: number }) =>
  x >= 0 && y >= 0 && x <= 1 && y <= 1;

/** The part of a box (0–1) on the picture; null when none is. */
function onPicture({ x, y, width, height }: Rect): Rect | null {
  const left = Math.max(0, x);
  const top = Math.max(0, y);
  const right = Math.min(1, x + width);
  const bottom = Math.min(1, y + height);
  return right > left && bottom > top
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : null;
}

/** The one shape an area is, when nothing is done to its edge. */
function onlyShape(area: AreaDraw): AreaShapeJob | null {
  const [part, ...more] = area.parts;
  return part?.op === 'add' &&
    !more.length &&
    !area.feather &&
    !area.invert &&
    !area.modify?.length
    ? part.shape
    : null;
}

/** The most pixels a side a canvas has. */
const MOST_SIDE = 16_384;

/**
 * An area moved in the picture's pixels. What a crop or a turn of the
 * picture under it moved (`doc`'s reframe: one box, an ellipse, kept
 * pixels) is drawn right where it is now, as sharp as it is kept: drawn on
 * this picture first, a mask of a photo cropped close would be made small
 * and blown up again. Any other is drawn as it was, then moved.
 */
async function drawMoved(
  context: OffscreenCanvasRenderingContext2D,
  { area, matrix }: Extract<AreaShapeJob, { kind: 'moved' }>,
  picture: ImageBitmap,
  sources: AreaSources,
) {
  const { width, height } = picture;
  const shape = onlyShape(area);
  const draw = (image: CanvasImageSource, size: Size) => {
    context.setTransform(...areaMatrixFrom(matrix, picture, size));
    context.drawImage(image, 0, 0);
  };
  switch (shape?.kind) {
    case 'pixels': {
      const pixels = await assetPixels(shape.asset);
      if (pixels) draw(pixels, pixels);
      break;
    }
    case 'rect':
    case 'ellipse':
      context.setTransform(...areaMatrixPixels(matrix, picture));
      fillBox(context, shape.kind, shape.rect, width, height);
      break;
    case 'radial':
      context.setTransform(...areaMatrixPixels(matrix, picture));
      fillRadial(context, shape.rect, shape.feather, width, height);
      break;
    case 'moved': {
      // A selection moved by hand, then with the picture: made on that as
      // large as it was, where all it is made of was on it.
      const was = movedFrom(matrix, picture);
      const by = Math.min(1, MOST_SIDE / Math.max(was.width, was.height));
      const [blank] = createCanvas(
        Math.max(1, Math.round(was.width * by)),
        Math.max(1, Math.round(was.height * by)),
      );
      const under = blank.transferToImageBitmap();
      const drawn = await areaCanvas(area, under, sources);
      letGoOf(under);
      draw(drawn, drawn);
      break;
    }
    default:
      context.setTransform(...areaMatrixPixels(matrix, picture));
      context.drawImage(await areaCanvas(area, picture, sources), 0, 0);
  }
  context.resetTransform();
  if (shape?.kind === 'ellipse' && shape.antialias === false) {
    harden(context, { x: 0, y: 0, width: 1, height: 1 });
  }
}

/**
 * Strokes painted one after another, what the ones before painted found
 * again: on a clear picture, or on `under` (what is there, drawn only where
 * no stroke on it is found, by its name: null for what nothing names, which
 * is painted on anew each time). One with an auto mask (a layer's brush
 * mask had it) reads the picture too.
 */
async function painted(
  { strokes, jobs }: Extract<AreaShapeJob, { kind: 'paint' }>,
  picture: ImageBitmap,
  sources: AreaSources,
  under?: { canvas: () => Promise<OffscreenCanvas>; name: string | null },
): Promise<OffscreenCanvas> {
  const { width, height } = picture;
  const see = {
    own: sources.own,
    alone: jobs && (() => sources.layer(jobs)),
    below: sources.below,
  };
  return strokesSeeing(strokes, picture, see, async (seen) => {
    const paint = (context: OffscreenCanvasRenderingContext2D, done: number) =>
      paintMaskStrokes(
        context,
        strokes.slice(done),
        width,
        height,
        pixelsSeen(seen),
        !!under,
      );
    if (under && under.name === null) {
      const canvas = await under.canvas();
      paint(contextOf(canvas), 0);
      return canvas;
    }
    const keys = strokeKeys(
      `area paint ${width}x${height}${under ? ` on ${under.name}` : ''}`,
      strokes,
      (index) =>
        strokes[index].autoMask === undefined
          ? ''
          : pictureKey(seen(strokes[index])),
    );
    const start = resumedCanvas<null>(keys, width, height);
    if (under && !start.done) {
      start.context.drawImage(await under.canvas(), 0, 0);
    }
    paint(start.context, start.done);
    await keepCanvas(keys, start.from, start.canvas, null);
    return start.canvas;
  });
}

/** One shape, opaque where it is, on a canvas the picture's size. */
async function shapeCanvas(
  shape: AreaShapeJob,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<OffscreenCanvas> {
  const { width, height } = picture;
  const [canvas, context] = createCanvas(width, height);
  context.fillStyle = '#000';
  switch (shape.kind) {
    case 'rect':
    case 'ellipse':
      fillBox(context, shape.kind, shape.rect, width, height);
      if (shape.kind === 'ellipse' && shape.antialias === false) {
        harden(context, shape.rect);
      }
      return canvas;
    case 'lasso':
      fillPath(context, shape.path, width, height);
      if (shape.antialias === false) {
        harden(context, pathExtent(shape.path));
      }
      return canvas;
    case 'linear':
      fillLinear(context, shape.line, width, height);
      return canvas;
    case 'radial':
      fillRadial(context, shape.rect, shape.feather, width, height);
      return canvas;
    case 'paint':
      return painted(shape, picture, sources);
    case 'pixels': {
      // Kept with the asset: drawn, never closed.
      const pixels = await assetPixels(shape.asset);
      if (pixels) context.drawImage(pixels, 0, 0, width, height);
      return canvas;
    }
    case 'subject': {
      const { cut } = shape;
      return sampled(shape, picture, sources, async (pixels, asker) => {
        const mask = await cachedSubjectMask(
          pixels,
          sources.status,
          // A cutout's own is asked for its layer.
          cut && (!asker || asker.step === SELECTED)
            ? sources.askerFor?.(cut.step)
            : asker,
        );
        return cut
          ? subjectAlpha(mask, pixels, cut).canvas
          : maskCanvas(mask, width, height);
      });
    }
    case 'sky': {
      const mask = await sampled(shape, picture, sources, (pixels, asker) =>
        cachedSkyMask(pixels, sources.status, asker),
      );
      return maskCanvas(mask, width, height);
    }
    case 'object': {
      const { at, rect } = shape;
      if (at && isOn(at)) {
        const found = await sampled(shape, picture, sources, (pixels, asker) =>
          cachedObjectAt(pixels, at, sources.status, asker),
        );
        const { mask } = answerOf(found, shape.take);
        return gridCanvas({ ...found, data: mask }, width, height, found.view);
      }
      // Pressed where a crop cut it off: what is left of the box it was in.
      const box = at ? onPicture(rect) : rect;
      if (!box) return canvas;
      const mask = await sampled(shape, picture, sources, (pixels, asker) =>
        cachedObjectMask(pixels, box, shape.strokes, sources.status, asker),
      );
      return gridCanvas(mask, width, height, mask.view);
    }
    case 'named': {
      await sampled(shape, picture, sources, async (pixels, asker) => {
        const on = thingsSeen(shape.boxes, pixels).filter(({ off }) => !off);
        // Those seen together one after another: what a view shows is kept a while.
        for (const { box, view } of on.sort(
          (a, b) => a.view.x - b.view.x || a.view.y - b.view.y,
        )) {
          const mask = await cachedObjectMask(
            pixels,
            box,
            undefined,
            sources.status,
            asker,
            view,
          );
          const drawn = gridCanvas(mask, width, height, mask.view);
          context.drawImage(drawn, 0, 0);
          drawn.width = 0;
        }
      });
      return canvas;
    }
    case 'depth': {
      const depth = await sampled(shape, picture, sources, (pixels, asker) =>
        cachedDepth(pixels, sources.status, asker),
      );
      return gridCanvas(
        {
          ...depth,
          data: depthRange(depth.data, shape.near, shape.far, shape.feather),
        },
        width,
        height,
      );
    }
    case 'people': {
      const { found, people } = await sampled(
        shape,
        picture,
        sources,
        (pixels, asker) => cachedPeople(pixels, sources.status, asker),
      );
      // Teeth are told by their color, on the picture itself.
      const data = shape.parts.includes('teeth')
        ? await pixelsOf(shape, picture, sources)
        : new Uint8ClampedArray(0);
      const person =
        shape.person === null
          ? null
          : personIn(people.persons, { ...shape, person: shape.person });
      if (shape.person !== null && person === null) return canvas;
      return canvasOf({
        data: peopleMask(
          found,
          people,
          person,
          shape.parts,
          data,
          width,
          height,
        ),
        width,
        height,
      });
    }
    case 'color': {
      const data = await pixelsOf(shape, picture, sources);
      const chosen = selectColor(data, width, height, {
        ...shape,
        x: shape.x * width,
        y: shape.y * height,
      });
      context.putImageData(new ImageData(chosen, width, height), 0, 0);
      return canvas;
    }
    case 'range': {
      const data = await pixelsOf(shape, picture, sources);
      return canvasOf({
        data: colorRange(data, width, height, shape),
        width,
        height,
      });
    }
    case 'channel': {
      const data = await pixelsOf(shape, picture, sources);
      const light = new Uint8ClampedArray(width * height);
      const pick = { red: 0, green: 1, blue: 2, luminosity: -1 }[shape.channel];
      for (let p = 0; p < light.length; p++) {
        const at = p * 4;
        const value =
          pick >= 0
            ? data[at + pick]
            : 0.2126 * data[at] + 0.7152 * data[at + 1] + 0.0722 * data[at + 2];
        light[p] = (value * data[at + 3]) / 255;
      }
      return canvasOf({ data: light, width, height });
    }
    case 'focus': {
      const data = await pixelsOf(shape, picture, sources);
      return canvasOf({
        data: focusArea(data, width, height, shape.range),
        width,
        height,
      });
    }
    case 'quick': {
      const scale = Math.min(1, QUICK_SIDE / Math.max(width, height));
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      const data = await pixelsOf(shape, picture, sources, w, h);
      const small = canvasOf({
        data: quickSelect(data, w, h, shape.strokes),
        width: w,
        height: h,
      });
      context.imageSmoothingQuality = 'high';
      context.drawImage(small, 0, 0, width, height);
      return canvas;
    }
    case 'layer': {
      const drawn = shape.clip
        ? await clipped(sources, shape.clip)
        : await sources.layer(shape.jobs);
      if (drawn) {
        context.drawImage(drawn, 0, 0, width, height);
        letGoOf(drawn);
      }
      return canvas;
    }
    case 'area':
      return areaCanvas(shape.area, picture, sources);
    case 'moved':
      await drawMoved(context, shape, picture, sources);
      return canvas;
    case 'calc': {
      const source = alphaOf(await areaCanvas(shape.source, picture, sources));
      const onto = alphaOf(await areaCanvas(shape.onto, picture, sources));
      return canvasOf({
        data: calculate(source.data, onto.data, shape.blend, shape.opacity),
        width,
        height,
      });
    }
  }
}

/** A mask, a byte a pixel. */
type Mask = Pick<MaskPart, 'data' | 'width' | 'height'>;

/** The same bytes as an alpha channel's. */
const alphaFrom = ({ data, width, height }: Mask): Alpha => ({
  data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
  width,
  height,
});

/** A mask as a part of a picture: all of it. */
const partOf = ({ data, width, height }: Mask): MaskPart => ({
  data,
  x: 0,
  y: 0,
  width,
  height,
  of: { width, height },
});

/** Runs `use` with the work looking at the picture its edge is found again in. */
const seenBy = <T>(
  work: EdgeWork,
  job: EdgeJob,
  picture: ImageBitmap,
  sources: AreaSources,
  use: (
    asker: Asker | undefined,
    on: Parameters<typeof strokesKept>[1],
  ) => Promise<T>,
): Promise<T> =>
  sampled(job, picture, sources, async (pixels, asker) => {
    const { size } = work;
    const noise = noiseTable(
      await (sources.noise?.(job, pixels) ?? noiseIn(pixels)),
      size.width / pixels.width,
    );
    work.looksAt(
      lookName(job, sources.picture),
      laidReader(pixels, size, work.at),
      noise,
    );
    return use(asker, {
      work,
      settings: edgeInPixels(job, size),
      pixels,
      noise,
    });
  });

/** An edge worked on: what it was, refined, before its soft edge. */
async function refined(
  work: EdgeWork,
  job: EdgeJob,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<Mask> {
  const { size } = work;
  const settings = edgeInPixels(job, size);
  const finding = (found: number, of: number) => {
    if (found) performance.mark(STROKE_FOUND);
    sources.finding?.(found, of);
  };
  const done = async () => ({
    ...size,
    data: await taken(work.refined(settings, finding), sources.live),
  });
  const made = changeLooks(job as AreaEdge)
    ? await seenBy(work, job, picture, sources, async (asker, on) => {
        await strokesKept(asker, on);
        const made = await done();
        keepStrokes(asker, on);
        return made;
      })
    : await done();
  if (!job.within) return made;
  // In a box alone, worked out as everywhere.
  const { even, radius, move } = settings;
  return changeWithin(
    alphaFrom({ ...size, data: work.first }),
    null,
    job.within,
    Math.max(size.width, size.height),
    Math.max(2, even, radius, Math.abs(move)),
    () => alphaFrom(made),
    1e-6,
  );
}

/**
 * An area whose last change is its edge refined, a byte a pixel: no canvas
 * of it is made. Null for any other.
 */
async function refinedArea(
  area: AreaDraw,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<Mask | null> {
  const changes = area.modify ?? [];
  const last = changes[changes.length - 1];
  if (last?.kind !== 'edge') return null;
  const { width, height } = picture;
  const first: AreaDraw = {
    ...area,
    feather: 0,
    invert: false,
    modify: changes.slice(0, -1),
  };
  // One in it, or drawn meanwhile, is worked out on its own: this one waits for it.
  const own = unkept(sources);
  const make = async () =>
    newEdgeWork(
      { width, height },
      (await areaAlpha(first, picture, own)).data,
      last,
    );
  const use = (work: EdgeWork) => refined(work, last, picture, sources);
  const made = sources.picture
    ? await edges.on(edgeName(first, last, sources.picture), make, use)
    : await use(await make());
  const { feather, invert } = area;
  if (!feather && !invert) return made;
  const pixels = featherInPixels(feather, { width, height });
  const data = await taken(
    softened(partOf(made), pixels, invert),
    sources.live,
  );
  return { width, height, data };
}

/** The area as a mask the size of `picture`, a byte a pixel. */
export async function areaAlpha(
  area: AreaDraw,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<Mask> {
  const edge = await refinedArea(area, picture, sources);
  if (edge) return edge;
  const { parts, modify = [], feather, invert } = area;
  const last = parts[parts.length - 1]?.shape;
  // Strokes just rubbed over it are bytes already: no canvas is made of them to be read again.
  if (last && isRubbed(last) && !modify.length && !feather && !invert) {
    performance.mark(AREA_DRAWN);
    const { width, height } = picture;
    const data = await rubbedMask(last, parts.slice(0, -1), picture, sources);
    return { width, height, data };
  }
  const canvas = await areaCanvas(area, picture, sources);
  const { width, height } = canvas;
  return { width, height, data: maskBytes(canvas) };
}

/**
 * What an area's edge is refined on, and what is painted on it by now (how
 * many of its strokes: `laid`): what the selection worker follows a hand by. An area with no edge of its own yet
 * is what one would be refined on, before its soft edge and inversion.
 */
export async function areaEdge(
  area: AreaDraw,
  picture: ImageBitmap,
  sources: AreaSources,
  known?: KnownEdge,
): Promise<PaintedEdge> {
  const changes = area.modify ?? [];
  const last = changes[changes.length - 1];
  const { width, height } = picture;
  const own = last?.kind === 'edge' && !last.within ? last : null;
  const first: AreaDraw = {
    ...area,
    feather: 0,
    invert: false,
    modify: own ? changes.slice(0, -1) : changes,
  };
  const name = edgeName(first, own ?? {}, sources.picture ?? '');
  const make = async () =>
    newEdgeWork(
      { width, height },
      (await areaAlpha(first, picture, unkept(sources))).data,
      own ?? {},
    );
  const use = async (work: EdgeWork) => {
    // Opened again: its strokes are here as they were kept, none for the hand to wait for.
    if (own && !work.painted && changeLooks(own as AreaEdge)) {
      await seenBy(work, own, picture, sources, async (asker, on) => {
        if (await strokesKept(asker, on)) {
          await taken(work.found(on.settings), sources.live);
        }
      });
    }
    return { ...paintedOf(work, name, known), width, height };
  };
  return sources.picture ? edges.on(name, make, use) : use(await make());
}

/** The hair along an edge found by the model, in the box it is changed in alone when there is one. */
async function hairy(
  alpha: Alpha,
  change: Extract<AreaModifyJob, { kind: 'hair' }>,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<Alpha> {
  const { width, height } = alpha;
  const data = await sampled(change, picture, sources, (pixels, asker) =>
    hairIn(
      alpha.data,
      { width, height },
      change,
      {
        input: pixels,
        read: (size) => boxReader(pixels, size),
        noise: () => noiseIn(pixels),
      },
      sources.status,
      asker,
      (done) => {
        if (sources.live?.() === false) throw new Error(NOT_WANTED);
        sources.finding?.(Math.round(done * 100), 100);
      },
    ),
  );
  const { within } = change;
  if (within) {
    const [left, right] = [within.x * width, (within.x + within.width) * width];
    const [top, bottom] = [
      within.y * height,
      (within.y + within.height) * height,
    ];
    for (let y = 0, p = 0; y < height; y++) {
      for (let x = 0; x < width; x++, p++) {
        if (x < left || x >= right || y < top || y >= bottom) {
          data[p] = alpha.data[p];
        }
      }
    }
  }
  return alphaFrom({ data, width, height });
}

/** One change of the selection so far (`AreaModify`), its sizes from shares of the short side. */
async function modified(
  alpha: Alpha,
  change: AreaModifyJob,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<Alpha> {
  if (change.kind === 'edge') {
    const { width, height } = alpha;
    const work = newEdgeWork({ width, height }, alpha.data, change);
    return alphaFrom(await refined(work, change, picture, sources));
  }
  if (change.kind === 'hair') return hairy(alpha, change, picture, sources);
  const short = Math.min(alpha.width, alpha.height);
  const pixels =
    change.kind === 'grow' ||
    change.kind === 'similar' ||
    change.kind === 'refine'
      ? await pixelsOf(change, picture, sources)
      : null;
  // Pixels it reaches past its edge: the box it changes reads that far round.
  const reach =
    change.kind === 'refine'
      ? (short * change.radius) / 100
      : 'amount' in change
        ? (short * change.amount) / 100
        : 0;
  const made = (alpha: Alpha, pixels: Uint8ClampedArray | null): Alpha => {
    switch (change.kind) {
      case 'expand':
        return expand(alpha, reach);
      case 'contract':
        return contract(alpha, reach);
      case 'border':
        return border(alpha, reach);
      case 'smooth':
        return smooth(alpha, reach);
      case 'grow':
      case 'similar':
        return similar(
          alpha,
          pixels as Uint8ClampedArray,
          change.tolerance,
          change.kind === 'grow',
        );
      case 'refine':
        return refineEdge(alpha, pixels as Uint8ClampedArray, {
          ...change,
          radius: reach,
        });
    }
  };
  if (!change.within) return made(alpha, pixels);
  return changeWithin(
    alpha,
    pixels,
    change.within,
    reach * 4 + 4,
    Math.max(2, reach),
    made,
  );
}

/**
 * An area as a live mask draws it: what its shapes look at is the masked
 * layer's own input, or, where they were sampled from the masked layer
 * itself (`from` its step, `self`), what that layer draws (`own`), or from
 * another layer, that layer drawn alone as the step carries it (`clip`:
 * `layerReads` names it); a layer's shape is that layer drawn alone too.
 * Where they were sampled in the photo's first steps (`upTo`, `without`)
 * goes: they look at what is under the layer now. Null when it has no shapes.
 */
export function liveAreaDraw(area: Area, self?: string): AreaDraw | null {
  const parts = area.parts.flatMap(({ op, shape }) => {
    const job = liveShape(shape, self);
    return job ? [{ op, shape: job }] : [];
  });
  if (!parts.length) return null;
  const modify = (area.modify ?? []).map(
    (change) => unsampled(change, self) as AreaModifyJob,
  );
  return {
    parts,
    feather: area.feather,
    invert: area.invert,
    ...(modify.length ? { modify } : {}),
  };
}

/**
 * A shape or change without where it was sampled: `own` when that was the
 * masked layer, `clip` when another.
 */
function unsampled<T extends object>(
  value: T,
  self: string | undefined,
): Omit<T, keyof Sampled> & { own?: true; clip?: string } {
  const {
    from,
    upTo: _upTo,
    without: _without,
    ...rest
  } = value as T & Sampled;
  if (!from) return rest;
  return from === self ? { ...rest, own: true } : { ...rest, clip: from };
}

function liveShape(shape: AreaShape, self?: string): AreaShapeJob | null {
  switch (shape.kind) {
    case 'layer':
      return { kind: 'layer', jobs: [], clip: shape.id };
    case 'area': {
      const area = liveAreaDraw(shape.area, self);
      return area ? { kind: 'area', area } : null;
    }
    case 'moved': {
      const area = liveAreaDraw(shape.area, self);
      return area ? { kind: 'moved', area, matrix: shape.matrix } : null;
    }
    case 'calc': {
      const source = liveAreaDraw(shape.source, self);
      const onto = liveAreaDraw(shape.onto, self);
      return source && onto ? { ...shape, source, onto } : null;
    }
    default:
      return unsampled(shape, self) as AreaShapeJob;
  }
}

/** What an area is drawn from for an edge to be refined on: that keeps it itself. */
const unkept = (sources: AreaSources): AreaSources => ({
  ...sources,
  picture: undefined,
  // Its own strokes alone are counted.
  finding: undefined,
  rubbed: sources.picture ?? sources.rubbed,
});

type Rubbed = Exclude<Over<AreaShapeJob>, { kind: 'paint' }>;

const isRubbed = (shape: AreaShapeJob): shape is Rubbed =>
  isOver(shape) && shape.kind !== 'paint';

/** Strokes that find what they are on (`quick`, `object`), over the parts before them: a byte a pixel. */
async function rubbedMask(
  shape: Rubbed,
  before: AreaDraw['parts'],
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<Uint8Array<ArrayBuffer>> {
  const { width, height } = picture;
  const size = { width, height };
  const { data } = before.length
    ? alphaOf(await folded(before, picture, sources))
    : { data: new Uint8ClampedArray(width * height) };
  const mask = new Uint8Array(data.buffer as ArrayBuffer);
  const name = sources.picture ?? sources.rubbed;
  const look =
    name === undefined ? null : `${shape.kind} ${lookName(shape, name)}`;
  await rubbed(
    mask,
    size,
    shape.strokes,
    {
      look,
      before,
      given: sources.given?.([...before, { op: 'add', shape }]),
      live: sources.live,
    },
    shape.kind === 'quick'
      ? spreading(() => pixelsOf(shape, picture, sources), size)
      : () => (strokes, selected) =>
          sampled(shape, picture, sources, async (pixels, asker) => {
            const found = await cachedObjectUnder(
              pixels,
              strokeAsk(strokes),
              sources.status,
              asker,
            );
            const thing = underStroke(
              found,
              strokes,
              size,
              maskOnGrid(selected, size, found),
            );
            const canvas =
              thing &&
              gridCanvas({ ...found, data: thing }, width, height, found.view);
            return laidUnder(
              canvas && new Uint8Array(alphaOf(canvas).data.buffer),
              size,
              strokes[strokes.length - 1],
            );
          }),
  );
  return mask;
}

/**
 * Parts put together in order: added, taken away, intersected, or painted
 * over those before, which are drawn only when what is painted on them isn't
 * found again.
 */
async function folded(
  parts: AreaDraw['parts'],
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<OffscreenCanvas> {
  const over = parts.map(({ shape }) => isOver(shape)).lastIndexOf(true);
  const shape = parts[over]?.shape;
  const before = parts.slice(0, Math.max(0, over));
  const canvas =
    shape && isOver(shape)
      ? shape.kind === 'paint'
        ? await painted(shape, picture, sources, {
            canvas: () => folded(before, picture, sources),
            name: areaNamed(before),
          })
        : canvasOf({
            width: picture.width,
            height: picture.height,
            data: await rubbedMask(shape, before, picture, sources),
          })
      : createCanvas(picture.width, picture.height)[0];
  const context = contextOf(canvas);
  for (const { op, shape } of parts.slice(over + 1)) {
    const drawn = await shapeCanvas(shape, picture, sources);
    context.globalCompositeOperation = FOLD[op] ?? 'source-over';
    context.drawImage(drawn, 0, 0);
    context.globalCompositeOperation = 'source-over';
  }
  return canvas;
}

function contextOf(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  return context;
}

/** What parts make, by name, where it is the same whatever is on the picture and all of it is here; null for any other. */
function areaNamed(parts: AreaDraw['parts']): string | null {
  const area = { parts, feather: 0, invert: false } as unknown as Area;
  return isAreaKept(area) &&
    !strokesLook(area) &&
    areaAssets(area).every(isAssetHere)
    ? areaName(area)
    : null;
}

/** What a drawn area is kept by, when it is the same whatever is on the picture and all it draws is here; null for any other. */
export function keysOfKept(
  { parts, modify, feather, invert }: AreaDraw,
  { width, height }: Size,
): string[] | null {
  const area = { parts, modify, feather, invert } as unknown as Area;
  return isAreaKept(area) &&
    !strokesLook(area) &&
    areaAssets(area).every(isAssetHere)
    ? strokeKeys(`area mask ${width}x${height}`, [area])
    : null;
}

/** The models that find a thing in a picture with nothing said of where: asked again, they answer at once. */
const ASKED: Partial<
  Record<
    AreaShapeJob['kind'],
    (
      picture: ImageBitmap,
      status: RenderContext['status'],
      asker?: Asker,
    ) => Promise<unknown>
  >
> = {
  sky: cachedSkyMask,
  depth: cachedDepth,
  people: cachedPeople,
};

const looksElsewhere = (sampled: SampledJob) =>
  !!(sampled.own || sampled.clip || sampled.under || sampled.jobs);

/**
 * What a live area of nothing but what models find in the picture under it,
 * its edge found again there, is kept by: every layer cut by one mask
 * draws it, and once is enough. Null for any other.
 */
export function keysOfFound(
  { parts, modify = [], feather, invert }: AreaDraw,
  picture: ImageBitmap,
): string[] | null {
  const isFound =
    parts.every(
      ({ shape }) =>
        shape.kind in ASKED && !looksElsewhere(shape as SampledJob),
    ) &&
    modify.every((change) => change.kind === 'edge' && !looksElsewhere(change));
  return isFound
    ? strokeKeys(
        `found mask ${picture.width}x${picture.height} ${pictureKey(picture)}`,
        [{ parts, modify, feather, invert }],
      )
    : null;
}

/** Asks what found an area again, for whoever draws it from what is kept: its answers are theirs to keep too. */
export async function askedAgain(
  { parts }: AreaDraw,
  picture: ImageBitmap,
  { status, asker }: Pick<AreaSources, 'status' | 'asker'>,
) {
  for (const { shape } of parts) {
    await ASKED[shape.kind]?.(picture, status, asker);
  }
}

/** An area that was drawn for a mask and is kept (`keysOfKept`), on a canvas of its own. */
function keptCanvas(
  area: AreaDraw,
  { width, height }: Size,
): OffscreenCanvas | null {
  const keys = keysOfKept(area, { width, height });
  const kept = keys && resumedCanvas<null>(keys, width, height);
  return kept?.done ? kept.canvas : null;
}

/**
 * The area as it is first there: a canvas, or bytes where its edge was
 * worked out (`edge`), or is refined on it by now (`first`: the mask before
 * that, which nobody has asked to draw).
 */
export async function areaMade(
  area: AreaDraw,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<
  | { canvas: OffscreenCanvas; bytes?: undefined }
  | { bytes: Mask; from: 'edge' | 'first' }
> {
  const edge = await refinedArea(area, picture, sources);
  if (edge) return { bytes: edge, from: 'edge' };
  const { parts, modify = [], feather, invert } = area;
  const { width, height } = picture;
  const first =
    sources.picture && !feather && !invert
      ? edges.firstOf(edgeName({ ...area, parts, modify }, {}, sources.picture))
      : null;
  return first
    ? { bytes: { width, height, data: first }, from: 'first' }
    : { canvas: await plainCanvas(area, picture, sources) };
}

/** The area as a mask the size of `picture`: opaque where it is. */
export async function areaCanvas(
  area: AreaDraw,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<OffscreenCanvas> {
  const edge = await refinedArea(area, picture, sources);
  return edge ? canvasOf(edge) : plainCanvas(area, picture, sources);
}

/** An area with no edge refined last (`areaCanvas`): what is kept of it, or of it before its soft edge and inversion, isn't drawn again. */
async function plainCanvas(
  area: AreaDraw,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<OffscreenCanvas> {
  const { width, height } = picture;
  const { feather, invert } = area;
  const whole = keptCanvas(area, picture);
  if (whole) return whole;
  const canvas =
    ((feather || invert) &&
      keptCanvas({ ...area, feather: 0, invert: false }, picture)) ||
    (await bareCanvas(area, picture, sources));
  return softenAndInvert(
    canvas,
    // As many pixels to a thousandth: a crop leaves a share a hair off.
    (100 * featherInPixels(feather, picture)) / Math.min(width, height),
    invert,
  ).canvas;
}

/** The mark each area drawn leaves in the worker's timeline: a profile, and the tests, tell by it that none is drawn again for what doesn't change it. */
const AREA_DRAWN = 'photo:area-mask';
/** Marks each stroke on an edge found, for tests: one kept is not. */
const STROKE_FOUND = 'photo:edge-stroke';

/** An area's parts and what they were changed by, before its soft edge and inversion. */
async function bareCanvas(
  { parts, modify = [] }: AreaDraw,
  picture: ImageBitmap,
  sources: AreaSources,
): Promise<OffscreenCanvas> {
  performance.mark(AREA_DRAWN);
  const [first, more] = parts;
  // One shape alone, on a canvas of its own (strokes are on one that is
  // kept): that is the selection already.
  const canvas =
    first?.op === 'add' &&
    !more &&
    first.shape.kind !== 'paint' &&
    !isOver(first.shape)
      ? await shapeCanvas(first.shape, picture, sources)
      : await folded(parts, picture, sources);
  if (!modify.length) return canvas;
  let alpha = alphaOf(canvas);
  for (const change of modify) {
    alpha = await modified(alpha, change, picture, sources);
  }
  return canvasOf(alpha);
}
