import type { FloatSamples } from '../codecs/float-tiff';
import { maskBounds } from '../core/area/mask-bounds';
import type { PixelBox } from '../retouch/pixels';
import { reading } from './cache';
import { writePixelFile } from './files';
import { drawnBoxOf } from './gpu/bounds';
import { gpuDevice } from './gpu/device';
import { keepInsidePicture, maskAlphaIn } from './gpu/mask';
import {
  bitmapOf,
  closePicture,
  floatsOf,
  type Picture,
  pictureOfBitmap,
} from './gpu/picture';
import { areaCanvas, isEmptyMask } from './mask/area';
import {
  chainsOf,
  compose,
  drawOnClear,
  failuresOf,
  pixelsAt,
} from './pipeline';
import type {
  AreaJob,
  AreaReport,
  BakeReport,
  StepFailure,
  StepJob,
} from './protocol';
import { cutToDrawn, grownBox } from './screen/drawn';
import { sourceOf } from './sources';
import { NO_SETTINGS, type Node, type PhotoState, type Work } from './state';
import { closeSurface, onDevice, pictureOf } from './surface';

/*
 * Worker only. Steps drawn into pixels of their own (the `bake` request:
 * merge, rasterize, stamp, a copy of a selection) and area selections drawn
 * as masks (the `area` request), at full size, each as an asset's file: a
 * float TIFF of the GPU engine's pictures (RT-129, P7: `cutOutPicture` and
 * `areaFileOfMask`, read a band at a time), a mask's alpha alone, written
 * by the file workers (RT-140). An area's shape is still drawn in 8 bits
 * over 8-bit views of those pictures (`areaCanvas`) and put up as the
 * mask. A trace (`trace.ts`) reads its picture the same way (`underOf`).
 */

/**
 * The result of `under`, the steps at the bottom of the photo: the last
 * run's pixels when it ran the same steps, else drawn from the source (a
 * proposal that was never run). An `owned` surface is the caller's to
 * close.
 */
export async function underOf(
  photo: PhotoState,
  under: StepJob[],
  work: Work,
): Promise<{ node: Node; owned: boolean }> {
  if (!under.length) {
    return {
      node: { surface: await sourceOf(photo), settings: NO_SETTINGS },
      owned: false,
    };
  }
  const index = under.length - 1;
  // The run's own steps say when they were tried again; a plan's don't.
  const asRun = under.map((job, i) => {
    const attempt = photo.jobs[i]?.attempt;
    return attempt ? { ...job, attempt } : job;
  });
  if (
    photo.jobs[index]?.id === under[index].id &&
    photo.chains[index] === chainsOf(asRun)[index]
  ) {
    const node = await pixelsAt(photo, index, work);
    if (work.failed) {
      // Drawn by the run, which said what it couldn't draw.
      const ids = new Set(under.map((job) => job.id));
      for (const { stepId, why } of await failuresOf(photo)) {
        if (ids.has(stepId)) work.failed(stepId, why);
      }
    }
    return { node, owned: false };
  }
  const source = await sourceOf(photo);
  const node = await reading([source], () =>
    compose({ surface: source, settings: NO_SETTINGS }, under, work),
  );
  return { node, owned: node.surface !== source };
}

/** The share of the frame the smallest cut takes, so its box never grows. */
const MIN_CUT = 0.01;

/**
 * A canvas's pixels as an asset's file: a float TIFF, written by the file
 * workers (`files.ts`), a band at a time read off the canvas. RGBA, or a
 * mask's alpha alone (`samples` 1).
 */
function pixelFile(
  canvas: OffscreenCanvas,
  samples: FloatSamples = 4,
  /** Sees each band's bytes as they are read (RGBA), `top` its first row. */
  seen?: (data: Uint8ClampedArray, top: number, rows: number) => void,
): Promise<Blob> {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  const { width, height } = canvas;
  return writePixelFile({ width, height, samples }, (top, rows) => {
    const { data } = context.getImageData(0, top, width, rows);
    seen?.(data, top, rows);
    const out = new Float32Array(width * rows * samples);
    // Each byte / 255, as `floatsOfBytes`: the 8-bit engine's, at 32 bits.
    if (samples === 4) {
      for (let i = 0; i < out.length; i++) out[i] = data[i] / 255;
    } else {
      for (let p = 0; p < out.length; p++) out[p] = data[p * 4 + 3] / 255;
    }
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

/** `picture` in 8 bits for what reads it so (an area's shapes), handed to `use` and let go after. */
async function inEightBits<T>(
  device: GPUDevice,
  picture: Picture,
  use: (bitmap: ImageBitmap) => Promise<T>,
): Promise<T> {
  const bitmap = await bitmapOf(device, picture);
  try {
    return await use(bitmap);
  } finally {
    bitmap.close();
  }
}

/**
 * An area selection as a mask over its picture (the result of
 * `area.under`), at full size: a new picture whose alpha is the area. The
 * area's shapes are drawn by the canvas and read the pictures they look
 * at in 8 bits (`areaCanvas`).
 */
async function areaMask(
  photo: PhotoState,
  area: AreaJob,
  work: Work,
): Promise<Picture> {
  const device = await gpuDevice();
  const base = await underOf(photo, area.under, work);
  try {
    onDevice(base.node.surface, device);
    const picture = pictureOf(base.node.surface);
    return await reading([base.node.surface], () =>
      inEightBits(device, picture, async (view) => {
        const canvas = await areaCanvas(area, view, {
          status: work.status,
          layer: async (jobs) => {
            const drawn = await drawOnClear(jobs, picture, work, 1);
            try {
              return await bitmapOf(device, drawn);
            } finally {
              closePicture(device, drawn);
            }
          },
          under: async (jobs, use) => {
            const sample = await underOf(photo, jobs, work);
            try {
              return await reading([sample.node.surface], () =>
                inEightBits(device, pictureOf(sample.node.surface), use),
              );
            } finally {
              if (sample.owned) closeSurface(sample.node.surface);
            }
          },
        });
        return pictureOfBitmap(device, canvas);
      }),
    );
  } finally {
    if (base.owned) closeSurface(base.node.surface);
  }
}

/** An area as a mask over its whole picture, an asset's file (the `area` request). */
export async function areaFile(
  photo: PhotoState,
  area: AreaJob,
): Promise<AreaReport | null> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const device = await gpuDevice();
  const mask = await areaMask(photo, area, work);
  try {
    return await areaFileOfMask(device, mask);
  } finally {
    closePicture(device, mask);
  }
}

/** An area's mask drawn over its whole picture as an asset's file; null when it is empty. */
export async function areaReportOf(
  mask: OffscreenCanvas,
): Promise<AreaReport | null> {
  if (isEmptyMask(mask)) return null;
  let bounds: PixelBox | null = null;
  // A mask means one number a pixel: its alpha alone (RT-140).
  const blob = await pixelFile(mask, 1, (data, top, rows) => {
    const band = maskBounds(data, mask.width, rows);
    if (!band) return;
    const y = band.y + top;
    bounds = bounds ? unionBox(bounds, { ...band, y }) : { ...band, y };
  });
  return { blob, frame: { width: mask.width, height: mask.height }, bounds };
}

/**
 * The alpha a mask's bounds count from: `maskBounds`'s, a byte over 8 (a
 * level rounds to 9 from 8.5 up).
 */
const BOUNDS_ABOVE = 8.5 / 255;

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
  const bounds = await drawnBoxOf(device, mask, BOUNDS_ABOVE);
  const blob = await writePixelFile(
    { width, height, samples: 1 },
    (top, rows) =>
      maskAlphaIn(device, mask, { x: 0, y: top, width, height: rows }, drawn),
  );
  return { blob, frame: { width, height }, bounds };
}

/**
 * Steps drawn into pixels of their own, at full size (see the `bake`
 * request), and which of them couldn't be drawn.
 */
export async function bake(
  photo: PhotoState,
  under: StepJob[],
  draw: StepJob[],
  clear: boolean,
  area?: AreaJob,
): Promise<{ report: BakeReport | null; failed: StepFailure[] }> {
  const failures = new Map<string, string>();
  const work: Work = {
    live: () => !photo.dropped,
    status: () => {},
    failed: (stepId, why) => failures.set(stepId, why),
  };
  const report = await bakeWith(photo, under, draw, clear, area, work);
  return {
    report,
    failed: [...failures].map(([stepId, why]) => ({ stepId, why })),
  };
}

async function bakeWith(
  photo: PhotoState,
  under: StepJob[],
  draw: StepJob[],
  clear: boolean,
  area: AreaJob | undefined,
  work: Work,
): Promise<BakeReport | null> {
  const device = await gpuDevice();
  // On a clear picture, what is under only gives its size.
  const base = await underOf(
    photo,
    under,
    clear ? { ...work, failed: undefined } : work,
  );
  try {
    onDevice(base.node.surface, device);
    return await reading([base.node.surface], async () => {
      const basePicture = pictureOf(base.node.surface);
      let drawn: Picture;
      let owned = true;
      if (clear) {
        drawn = await drawOnClear(
          draw,
          basePicture,
          work,
          1,
          base.node.settings,
        );
      } else {
        const node = await compose(base.node, draw, work);
        drawn = pictureOf(node.surface);
        owned = node.surface !== base.node.surface;
      }
      try {
        if (!area) return await cutOutPicture(device, drawn);
        // What the selection looks at isn't in the pixels.
        const mask = await areaMask(photo, area, {
          ...work,
          failed: undefined,
        });
        try {
          return await cutOutPicture(device, drawn, mask);
        } finally {
          closePicture(device, mask);
        }
      } finally {
        if (owned) closePicture(device, drawn);
      }
    });
  } finally {
    if (base.owned) closeSurface(base.node.surface);
  }
}
