import type { FloatSamples } from '../codecs/float-tiff';
import { BOUNDS_ABOVE, BYTE_SHARES, maskBand } from '../core/area/mask-bounds';
import type { Size } from '../core/types';
import { FILLED } from '../layers/inpaint/parts';
import type { PixelBox } from '../retouch/pixels';
import type { Laid } from '../selection/spread/lay';
import { holdDrawn, holdPicture } from './assets';
import { reading } from './cache';
import { createCanvas } from './canvas';
import { writePixelFile } from './files';
import { drawnBoxOf } from './gpu/bounds';
import { keepInsidePicture, maskAlphaIn } from './gpu/mask';
import { closePicture, floatsOf, type Picture } from './gpu/picture';
import {
  type AreaSources,
  areaAlpha,
  areaCanvas,
  areaEdge,
  areaMade,
  canvasOf,
} from './mask/area';
import { noiseIn } from './mask/area-edge';
import { keepInside } from './mask/mask';
import { readBands } from './mask/mask-bytes';
import { askerFor, selecting } from './models/answering';
import { madeOf } from './models/model-answers';
import { noiseSeen } from './noise';
import { chainsOf, compose, drawOnClear, pixelsAt } from './pipeline';
import type {
  AreaDraw,
  AreaExtent,
  AreaJob,
  AreaReport,
  BakeReply,
  BakeReport,
  KnownEdge,
  Painted,
  PaintJob,
  StepJob,
  WorkerRequest,
} from './protocol';
import { photoSideOf } from './scene';
import { cutToDrawn, grownBox } from './screen/drawn';
import { asRun, pictureOf, tellFailed } from './screen/look';
import { sourceOf } from './sources';
import { NO_SETTINGS, type Node, type PhotoState, type Work } from './state';
import { GivenRubs } from './strokes/area-rub';
import { pictureKey, strokeKeys } from './strokes/stroke-cache';
import type { DrawnEffect } from './style';

/*
 * Worker only. Steps drawn into pixels of their own (the `bake` request:
 * merge, rasterize, stamp, a copy of a selection) and area selections drawn
 * as masks (the `area` request), at full size, each as an asset's file: a
 * float TIFF of their pixels (RT-129; the 8-bit engine's bytes as floats
 * until the GPU engine hands its own over, P7: `cutOutPicture` and
 * `areaFileOfMask` take its pictures, read a band at a time), a mask's
 * alpha alone, written by the file workers (RT-140). A trace
 * (`trace.ts`) reads its picture the same way (`underOf`).
 */

/**
 * The result of `under`, the steps at the bottom of the photo: the last
 * run's pixels when it ran the same steps, else drawn over those of the
 * steps it has (a proposal that was never run, the photo as it was at
 * another moment). `owned` pixels are the caller's to close.
 */
export async function underOf(
  photo: PhotoState,
  under: StepJob[],
  work: Work,
): Promise<{ node: Node; owned: boolean }> {
  if (!under.length) {
    return {
      node: { bitmap: await sourceOf(photo), settings: NO_SETTINGS },
      owned: false,
    };
  }
  const index = under.length - 1;
  if (
    photo.jobs[index]?.id === under[index].id &&
    photo.chains[index] === chainsOf(asRun(photo, under))[index]
  ) {
    const node = await pixelsAt(photo, index, work);
    tellFailed(photo, under, work);
    return { node, owned: false };
  }
  return { node: await pictureOf(photo, under, work), owned: true };
}

/** The photo steps are drawn in from its first, apart from its run, as `Work.scene`. */
function sceneIn(photo: PhotoState, jobs: StepJob[], work: Work): Work {
  if (!photo.size) return work;
  const own = jobs.slice(0, photoSideOf(jobs));
  return {
    ...work,
    scene: {
      jobs,
      size: photo.size,
      own: (use) => onUnder(photo, own, { ...work, failed: undefined }, use),
    },
  };
}

/** Runs `use` on the result of `under`, open while it does. */
export async function onUnder<T>(
  photo: PhotoState,
  under: StepJob[],
  work: Work,
  use: (picture: ImageBitmap) => Promise<T>,
): Promise<T> {
  const { node, owned } = await underOf(photo, under, work);
  try {
    return await reading([node.bitmap], () => use(node.bitmap));
  } finally {
    if (owned) node.bitmap.close();
  }
}

/** The share of the frame the smallest cut takes, so its box never grows. */
const MIN_CUT = 0.01;

/** Takes a band's bytes as they are read (RGBA), `top` its first row, and gives what goes in the file in `out`. */
type BandRead = (
  data: Uint8ClampedArray,
  top: number,
  rows: number,
  out: Float32Array,
) => void;

/** All four of a pixel: the 8-bit engine's, at 32 bits. */
const EACH: BandRead = (data, _top, _rows, out) => {
  for (let i = 0; i < out.length; i++) out[i] = BYTE_SHARES[data[i]];
};

/**
 * A canvas's pixels as an asset's file: a float TIFF, written by the file
 * workers (`files.ts`), a band at a time read off the canvas. RGBA, or a
 * mask's alpha alone (`samples` 1).
 */
function pixelFile(
  canvas: OffscreenCanvas,
  samples: FloatSamples = 4,
  read: BandRead = EACH,
): Promise<Blob> {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  const { width, height } = canvas;
  return writePixelFile({ width, height, samples }, (top, rows) => {
    const { data } = context.getImageData(0, top, width, rows);
    const out = new Float32Array(width * rows * samples);
    read(data, top, rows, out);
    return out;
  });
}

/** The pixels cut to what is drawn on them, as an asset's file; null when nothing is. */
export async function cutOut(bitmap: ImageBitmap): Promise<BakeReport | null> {
  // The box of a layer is never under 1% of the frame: a smaller cut gets a
  // clear margin rather than being stretched.
  const cut = cutToDrawn(bitmap, MIN_CUT);
  if (!cut) return null;
  return { blob: await pixelFile(cut.canvas), ...cut.box, frame: cut.frame };
}

/**
 * `cutOut` for the GPU engine's picture (only what is inside `mask`'s
 * alpha, when given: a copy of a selection): the drawn box found on the
 * GPU, grown as `cutOut` grows it, its floats written as the picture
 * holds them, a band of rows read off the GPU at a time (`floatsOf` by
 * box). No 8-bit round trip: a value past 0–1 keeps every bit. `picture`
 * and `mask` are left to the caller.
 */
export async function cutOutPicture(
  device: GPUDevice,
  picture: Picture,
  mask: Picture | null = null,
): Promise<BakeReport | null> {
  const inside = mask ? keepInsidePicture(device, picture, mask) : picture;
  try {
    const drawn = await drawnBoxOf(device, inside);
    if (!drawn) return null;
    const frame = { width: picture.width, height: picture.height };
    const box = grownBox(drawn, frame, MIN_CUT);
    const blob = await writePixelFile(
      { width: box.width, height: box.height, samples: 4 },
      (top, rows) =>
        floatsOf(device, inside, {
          x: box.x,
          y: box.y + top,
          width: box.width,
          height: rows,
        }),
    );
    return { blob, ...box, frame };
  } finally {
    if (inside !== picture) closePicture(device, inside);
  }
}

/** The box around two boxes. */
function unionBox(a: PixelBox, b: PixelBox): PixelBox {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/** `underOf` for a selection to look at: what models say of it is known by the steps it is of, however often it is drawn. */
async function lookOf(photo: PhotoState, under: StepJob[], work: Work) {
  const found = await underOf(photo, under, work);
  const chain = chainsOf(asRun(photo, under)).at(-1) ?? 'source';
  madeOf(`${pictureKey(photo)} ${chain}`, found.node.bitmap);
  return found;
}

/** All that the last stroke of an area's parts was found by, by name. */
const rubName = (
  photo: PhotoState,
  under: StepJob[],
  parts: AreaDraw['parts'],
) =>
  strokeKeys(
    `${pictureKey(photo)} ${chainsOf(under).at(-1)}`,
    parts.map(({ op, shape }) => [op, shape]),
  )[parts.length];

/** What the last stroke of an area took is on its way (`laid` left out), or here: null, it took nothing, undefined, it won't come. */
export function areaRubbed(
  photo: PhotoState,
  { under, parts }: AreaJob,
  came?: { laid?: Laid | null },
) {
  const name = rubName(photo, under, parts);
  if (!came) {
    photo.rubs ??= new GivenRubs();
    photo.rubs.expect(name);
  } else {
    photo.rubs?.give(name, came.laid);
  }
}

/** Runs `use` on an area selection's picture (the result of `area.under`), and what its shapes look at. */
async function onArea<T>(
  photo: PhotoState,
  area: AreaJob,
  work: Work,
  use: (picture: ImageBitmap, sources: AreaSources) => Promise<T>,
  asked: Pick<AreaSources, 'live' | 'finding' | 'asker'> = {},
): Promise<T> {
  const base = await lookOf(photo, area.under, work);
  try {
    const picture = base.node.bitmap;
    return await reading([picture], () =>
      use(picture, {
        live: work.live,
        asker: selecting(photo, work.answers?.keptOnly),
        ...asked,
        status: work.status,
        askerFor: (step) => askerFor(photo, step),
        picture: `${pictureKey(photo)} ${chainsOf(area.under).at(-1)} ${picture.width}x${picture.height}`,
        given: (parts) => photo.rubs?.of(rubName(photo, area.under, parts)),
        layer: (jobs) => drawOnClear(jobs, picture, work, 1),
        under: async (jobs, use) => {
          const sample = await lookOf(photo, jobs, work);
          try {
            return await reading([sample.node.bitmap], () =>
              use(sample.node.bitmap),
            );
          } finally {
            if (sample.owned) sample.node.bitmap.close();
          }
        },
        noise: (job, pixels) =>
          noiseSeen(
            photo,
            { from: job.noise, look: job, shown: area.under },
            work,
            () => noiseIn(pixels),
          ),
      }),
    );
  } finally {
    if (base.owned) base.node.bitmap.close();
  }
}

/** An area selection as a mask over its picture, at full size. */
export const areaMask = (
  photo: PhotoState,
  area: AreaJob,
  work: Work,
): Promise<OffscreenCanvas> =>
  onArea(photo, area, work, (picture, sources) =>
    areaCanvas(area, picture, sources),
  );

/** The same, a byte a pixel; its edge left where it is once it isn't `live`. */
export const areaMaskBytes = (
  photo: PhotoState,
  area: AreaJob,
  work: Work,
  asked: Pick<AreaSources, 'live' | 'finding' | 'asker'>,
) =>
  onArea(
    photo,
    area,
    work,
    (picture, sources) => areaAlpha(area, picture, sources),
    asked,
  );

/** What its edge is refined on, and what is painted on it (`areaEdge`). */
export const areaEdgeOf = (
  photo: PhotoState,
  area: AreaJob,
  work: Work,
  known?: KnownEdge,
) =>
  onArea(photo, area, work, (picture, sources) =>
    areaEdge(area, picture, sources, known),
  );

/** An area as a mask over its whole picture, an asset's file (the `area` request). */
export async function areaFile(
  photo: PhotoState,
  area: AreaJob,
  /** Whether its file is to be kept as an asset: its pixels are held for that (`holdDrawn`). */
  keep = false,
): Promise<AreaReport | null> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const made = await onArea(photo, area, work, (picture, sources) =>
    areaMade(area, picture, sources),
  );
  if (!made.bytes) {
    const report = await areaReportOf(made.canvas);
    return report && keep
      ? { ...report, held: holdDrawn(made.canvas) }
      : report;
  }
  const report = await reportOfBytes(made.bytes);
  // One with an edge refined on it is kept beside that, which is what is drawn.
  return report && keep && made.from === 'edge'
    ? {
        ...report,
        held: holdPicture(canvasOf(made.bytes).transferToImageBitmap()),
      }
    : report;
}

/** `areaReportOf` for a mask that is bytes already. */
export async function reportOfBytes({
  data,
  width,
  height,
}: {
  data: Uint8Array | Uint8ClampedArray;
} & Size): Promise<AreaReport | null> {
  const { read, told } = measuring({ width, height }, 1);
  const blob = await writePixelFile(
    { width, height, samples: 1 },
    (top, rows) => {
      const out = new Float32Array(width * rows);
      read(data.subarray(top * width, (top + rows) * width), top, rows, out);
      return out;
    },
  );
  const extent = told();
  return extent && { blob, ...extent };
}

/** Measures a mask's rows as they are read (`maskBand`), RGBA or its alphas alone (`stride` 1); `out` is given their alphas. */
function measuring({ width, height }: Size, stride: 1 | 4 = 4) {
  let bounds: PixelBox | null = null;
  let filled = 0;
  let empty = true;
  return {
    read(
      data: Uint8ClampedArray | Uint8Array,
      top: number,
      rows: number,
      out?: Float32Array,
    ) {
      const band = maskBand(data, width, rows, FILLED, out, stride);
      filled += band.filled;
      empty &&= band.empty;
      if (!band.bounds) return;
      const at = { ...band.bounds, y: band.bounds.y + top };
      bounds = bounds ? unionBox(bounds, at) : at;
    },
    /** Null when nothing is in it, not even a little. */
    told: (): AreaExtent | null =>
      empty
        ? null
        : {
            frame: { width, height },
            bounds,
            share: filled / (width * height),
          },
  };
}

/** Where an area is and how much of its picture it covers, and of each of `lines` across it, no file made of it (the `area-measure` request). */
export async function areaMeasured(
  photo: PhotoState,
  area: AreaJob,
  lines = 0,
): Promise<AreaExtent | null> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const mask = await areaMask(photo, area, work);
  const { read, told } = measuring(mask);
  const { width, height } = mask;
  const covered = new Float64Array(lines);
  const counted = new Float64Array(lines);
  readBands(mask, (data, top, rows) => {
    read(data, top, rows);
    for (let y = 0; lines && y < rows; y++) {
      const line = Math.floor(((top + y) * lines) / height);
      counted[line] += width * 255;
      for (let i = y * width * 4 + 3; i < (y + 1) * width * 4; i += 4) {
        covered[line] += data[i];
      }
    }
  });
  const extent = told();
  return extent && lines
    ? {
        ...extent,
        lines: Array.from(covered, (sum, i) => sum / (counted[i] || 1)),
      }
    : extent;
}

/** An area's mask drawn over its whole picture as an asset's file; null when it is empty. */
export async function areaReportOf(
  mask: OffscreenCanvas,
): Promise<AreaReport | null> {
  const { read, told } = measuring(mask);
  // A mask means one number a pixel: its alpha alone (RT-140).
  const blob = await pixelFile(mask, 1, read);
  const extent = told();
  return extent && { blob, ...extent };
}

/**
 * `areaReportOf` for the GPU engine's mask (a picture whose alpha is the
 * area): empty when nothing is drawn (alpha above 0), its alpha written
 * as it holds it, one float a pixel, a band of rows at a time read off
 * the GPU only where it is drawn (`maskAlphaIn`), the bounds found on the
 * GPU (`drawnBoxOf`). `mask` is left to the caller.
 */
export async function areaFileOfMask(
  device: GPUDevice,
  mask: Picture,
): Promise<AreaReport | null> {
  const drawn = await drawnBoxOf(device, mask);
  if (!drawn) return null;
  const { width, height } = mask;
  const bounds = await drawnBoxOf(device, mask, (BOUNDS_ABOVE + 0.5) / 255);
  let filled = 0;
  const blob = await writePixelFile(
    { width, height, samples: 1 },
    async (top, rows) => {
      const band = { x: 0, y: top, width, height: rows };
      const alpha = await maskAlphaIn(device, mask, band, drawn);
      for (const value of alpha) if (value * 255 > FILLED) filled++;
      return alpha;
    },
  );
  const share = filled / (width * height);
  return { blob, frame: { width, height }, bounds, share };
}

/** How many rows are read at a time. */
const LOOK_ROWS = 512;

/** How much rounding can hide of how much is drawn, 0–1. */
const MOST_ROUNDED = 4 / 255;

/**
 * `drawn` (layers on a clear picture) in the colors it has in `seen`, the
 * same drawn over `below`: laid normally there, it looks as its blends made
 * it. New pixels.
 */
function asSeenOver(
  drawn: ImageBitmap,
  seen: ImageBitmap,
  below: ImageBitmap,
): ImageBitmap {
  const { width, height } = drawn;
  const [canvas, context] = createCanvas(width, height);
  const [, seenContext] = createCanvas(width, height);
  const [, belowContext] = createCanvas(width, height);
  context.drawImage(drawn, 0, 0);
  seenContext.drawImage(seen, 0, 0);
  belowContext.drawImage(below, 0, 0);
  for (let top = 0; top < height; top += LOOK_ROWS) {
    const rows = Math.min(LOOK_ROWS, height - top);
    const band = context.getImageData(0, top, width, rows);
    const over = seenContext.getImageData(0, top, width, rows).data;
    const under = belowContext.getImageData(0, top, width, rows).data;
    const { data } = band;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const all = over[i + 3] / 255;
      const there = under[i + 3] / 255;
      let share = data[i + 3] / 255;
      if (there === 1) {
        // Rounded, a color can need a little more than is drawn to be had.
        let needed = share;
        for (let c = i; c < i + 3; c++) {
          const room = over[c] < under[c] ? under[c] : 255 - under[c];
          needed = Math.max(needed, Math.abs(over[c] - under[c]) / room || 0);
        }
        share = Math.min(1, share + MOST_ROUNDED, needed);
        data[i + 3] = Math.ceil(share * 255 - 1e-6);
        share = data[i + 3] / 255;
      }
      const rest = (1 - share) * there;
      for (let c = i; c < i + 3; c++) {
        data[c] = Math.round((over[c] * all - under[c] * rest) / share);
      }
    }
    context.putImageData(band, 0, top);
  }
  return canvas.transferToImageBitmap();
}

/** A style's pictures as files, one at a time, from the lowest. */
async function effectFiles(
  drawn: DrawnEffect[],
  { width, height }: Size,
): Promise<NonNullable<BakeReply['effects']>> {
  const made: NonNullable<BakeReply['effects']> = [];
  for (const { part, picture, x, y } of drawn) {
    const [canvas, context] = createCanvas(width, height);
    context.drawImage(picture, x, y);
    picture.close();
    const whole = canvas.transferToImageBitmap();
    try {
      const report = await cutOut(whole);
      if (report) made.push({ ...part, report });
    } finally {
      whole.close();
    }
  }
  return made;
}

/**
 * Steps drawn into pixels of their own, at full size (see the `bake`
 * request), and which of them couldn't be drawn.
 */
export async function bake(
  photo: PhotoState,
  {
    under,
    draw,
    clear,
    area,
    known,
    over,
    effects,
  }: Omit<Extract<WorkerRequest, { type: 'bake' }>, 'type' | 'id' | 'photoId'>,
): Promise<BakeReply> {
  const failures = new Map<string, string>();
  const drawnEffects: DrawnEffect[] = [];
  let smoothed = false;
  const work: Work = {
    live: () => !photo.dropped,
    status: () => {},
    failed: (stepId, why) => failures.set(stepId, why),
    ...(effects
      ? { effects: { of: effects, tell: (each) => drawnEffects.push(each) } }
      : {}),
    ...(known
      ? {
          answers: {
            photo,
            size: 'full',
            known: () => known,
            used: () => {},
            keptOnly: {
              smoothed: () => {
                smoothed = true;
              },
            },
          },
        }
      : {}),
  };
  let made: BakeReply['effects'];
  const report = await bakeWith(
    photo,
    under,
    draw,
    clear,
    area,
    work,
    async (drawn, base) => {
      if (effects) {
        made = await effectFiles(drawnEffects, drawn);
        return null;
      }
      if (!over) return cutOut(drawn);
      const below = over.length
        ? await drawOnClear(over, base.bitmap, work, 1)
        : base.bitmap;
      const { bitmap: seen } = await reading([below], () =>
        compose(
          { bitmap: below, settings: base.settings },
          draw,
          sceneIn(photo, [...under, ...draw], work),
        ),
      );
      const looked = asSeenOver(drawn, seen, below);
      if (seen !== below) seen.close();
      if (below !== base.bitmap) below.close();
      try {
        return await cutOut(looked);
      } finally {
        looked.close();
      }
    },
  );
  return {
    report,
    failed: [...failures].map(([stepId, why]) => ({ stepId, why })),
    ...(smoothed ? { smoothed } : {}),
    ...(made ? { effects: made } : {}),
  };
}

async function bakeWith<T>(
  photo: PhotoState,
  under: StepJob[],
  draw: StepJob[],
  clear: boolean,
  area: AreaJob | undefined,
  work: Work,
  /** What is wanted of the pixels, which are let go after. */
  take: (drawn: ImageBitmap, base: Node) => Promise<T>,
): Promise<T> {
  // On a clear picture, what is under only gives its size.
  const base = await underOf(
    photo,
    under,
    clear ? { ...work, failed: undefined } : work,
  );
  try {
    return await reading([base.node.bitmap], async () => {
      const drawn = clear
        ? await drawOnClear(draw, base.node.bitmap, work, 1, base.node.settings)
        : (
            await compose(
              base.node,
              draw,
              sceneIn(photo, [...under, ...draw], work),
            )
          ).bitmap;
      try {
        if (!area) return await take(drawn, base.node);
        // What the selection looks at isn't in the pixels.
        const quiet: Work = { ...work, failed: undefined };
        const mask = await reading([drawn], () => areaMask(photo, area, quiet));
        const inside = keepInside(drawn, mask);
        try {
          return await take(inside, base.node);
        } finally {
          inside.close();
        }
      } finally {
        if (clear || drawn !== base.node.bitmap) drawn.close();
      }
    });
  } finally {
    if (base.owned) base.node.bitmap.close();
  }
}

/**
 * Steps drawn as a picture for the screen, a video or a page, no file made
 * (the `paint` request): cut to what is drawn when they are on a clear
 * picture, and as large as it is wanted.
 */
export function paint(
  photo: PhotoState,
  { under, draw, clear }: Pick<PaintJob, 'under' | 'draw' | 'clear'>,
  to?: Size,
): Promise<Painted | null> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  return bakeWith(photo, under, draw, clear, undefined, work, async (drawn) => {
    const size = to ?? { width: drawn.width, height: drawn.height };
    const across = size.width / drawn.width;
    const down = size.height / drawn.height;
    const cut = clear ? cutToDrawn(drawn) : null;
    if (clear && !cut) return null;
    const box = cut?.box ?? { x: 0, y: 0, ...drawnSize(drawn) };
    // Whole pixels of the size it is wanted at, so it is as sharp there.
    const x = Math.floor(box.x * across);
    const y = Math.floor(box.y * down);
    const width = Math.max(1, Math.ceil((box.x + box.width) * across) - x);
    const height = Math.max(1, Math.ceil((box.y + box.height) * down) - y);
    const [canvas, context] = createCanvas(width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      cut?.canvas ?? drawn,
      box.x * across - x,
      box.y * down - y,
      box.width * across,
      box.height * down,
    );
    return { picture: canvas.transferToImageBitmap(), x, y, width, height };
  });
}

const drawnSize = ({ width, height }: Size): Size => ({ width, height });
