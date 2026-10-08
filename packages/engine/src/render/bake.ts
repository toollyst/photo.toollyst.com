import { areaCanvas, isEmptyMask } from './area';
import { reading } from './cache';
import { createCanvas } from './canvas';
import { chainsOf, compose, drawAlone, pixelsAt } from './pipeline';
import type { AreaJob, AreaReport, BakeReport, StepJob } from './protocol';
import { sourceOf } from './sources';
import { NO_SETTINGS, type Node, type PhotoState, type Work } from './state';

/*
 * Worker only. Steps drawn into pixels of their own (the `bake` request:
 * merge, rasterize, stamp, a copy of a selection) and area selections drawn
 * as masks (the `area` request), at full size.
 */

/**
 * The result of `under`, the steps at the bottom of the photo: the last
 * run's pixels when it ran the same steps, else drawn from the source (a
 * proposal that was never run). `owned` pixels are the caller's to close.
 */
async function underOf(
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
    photo.chains[index] === chainsOf(under)[index]
  ) {
    return { node: await pixelsAt(photo, index, work), owned: false };
  }
  const source = await sourceOf(photo);
  const node = await reading([source], () =>
    compose({ bitmap: source, settings: NO_SETTINGS }, under, work),
  );
  return { node, owned: node.bitmap !== source };
}

/** The share of the frame the smallest cut takes, so its box never grows. */
const MIN_CUT = 0.01;

/** Grows a cut `[from, from + size)` to at least `least`, inside `[0, total)`. */
function atLeast(from: number, size: number, least: number, total: number) {
  if (size >= least) return [from, size];
  const grown = Math.min(total, least);
  const start = Math.max(
    0,
    Math.min(from - Math.floor((grown - size) / 2), total - grown),
  );
  return [start, grown];
}

/** The pixels cut to what is drawn on them, as a PNG; null when nothing is. */
async function cutOut(bitmap: ImageBitmap): Promise<BakeReport | null> {
  const { width, height } = bitmap;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4 + 3] === 0) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right < 0) return null;
  // The box of a layer is never under 1% of the frame: a smaller cut gets a
  // clear margin rather than being stretched.
  const [x, w] = atLeast(
    left,
    right - left + 1,
    Math.ceil(width * MIN_CUT),
    width,
  );
  const [y, h] = atLeast(
    top,
    bottom - top + 1,
    Math.ceil(height * MIN_CUT),
    height,
  );
  const [cut, cutContext] = createCanvas(w, h);
  cutContext.drawImage(canvas, -x, -y);
  return {
    blob: await cut.convertToBlob({ type: 'image/png' }),
    x,
    y,
    width: w,
    height: h,
    frame: { width, height },
  };
}

/**
 * An area selection as a mask over its picture (the result of `area.under`),
 * at full size.
 */
async function areaMask(
  photo: PhotoState,
  area: AreaJob,
  work: Work,
): Promise<OffscreenCanvas> {
  const base = await underOf(photo, area.under, work);
  try {
    const picture = base.node.bitmap;
    return await reading([picture], () =>
      areaCanvas(area, picture, {
        status: work.status,
        layer: (jobs) => drawAlone(jobs, picture, work, 1),
        under: async (jobs, use) => {
          const sample = await underOf(photo, jobs, work);
          try {
            return await reading([sample.node.bitmap], () =>
              use(sample.node.bitmap),
            );
          } finally {
            if (sample.owned) sample.node.bitmap.close();
          }
        },
      }),
    );
  } finally {
    if (base.owned) base.node.bitmap.close();
  }
}

/** An area as a PNG mask over its whole picture (the `area` request). */
export async function areaFile(
  photo: PhotoState,
  area: AreaJob,
): Promise<AreaReport | null> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const mask = await areaMask(photo, area, work);
  if (isEmptyMask(mask)) return null;
  return {
    blob: await mask.convertToBlob({ type: 'image/png' }),
    frame: { width: mask.width, height: mask.height },
  };
}

/** Pixels with only what is inside the mask kept, as new pixels. */
function keepInside(bitmap: ImageBitmap, mask: OffscreenCanvas): ImageBitmap {
  const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
  context.drawImage(bitmap, 0, 0);
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(mask, 0, 0, bitmap.width, bitmap.height);
  return canvas.transferToImageBitmap();
}

/** Steps drawn into pixels of their own, at full size (see the `bake` request). */
export async function bake(
  photo: PhotoState,
  under: StepJob[],
  draw: StepJob[],
  clear: boolean,
  area?: AreaJob,
): Promise<BakeReport | null> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const base = await underOf(photo, under, work);
  try {
    return await reading([base.node.bitmap], async () => {
      const { width, height } = base.node.bitmap;
      let start = base.node;
      if (clear) {
        const [blank] = createCanvas(width, height);
        start = {
          bitmap: blank.transferToImageBitmap(),
          settings: base.node.settings,
        };
      }
      try {
        const result = await reading([start.bitmap], () =>
          compose(start, draw, work),
        );
        try {
          if (!area) return await cutOut(result.bitmap);
          const mask = await reading([result.bitmap], () =>
            areaMask(photo, area, work),
          );
          const inside = keepInside(result.bitmap, mask);
          try {
            return await cutOut(inside);
          } finally {
            inside.close();
          }
        } finally {
          if (result.bitmap !== start.bitmap) result.bitmap.close();
        }
      } finally {
        if (clear) start.bitmap.close();
      }
    });
  } finally {
    if (base.owned) base.node.bitmap.close();
  }
}
