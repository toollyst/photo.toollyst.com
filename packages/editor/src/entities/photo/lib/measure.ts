import {
  cutOrFilled,
  DENOISE_TOOL,
  isStepOn,
  jobsOf,
  NOISE_TOOL,
  type PhotoDocument,
  type PhotoPorts,
  type PixelsAround,
  RAW_TOOL,
  SHARPEN_TOOL,
  type Step,
  stepRefs,
  stepZone,
} from '@photo/doc';
import { type LevelCounts, renderEngine, type Size } from '@photo/engine';

import { canvasToBlob } from '../../../shared/lib/image';
import { usePhotoStore } from '../model/store';
import type { Photo } from '../model/types';
import { documentPixels } from './render-steps';

/*
 * What a photo shows, in numbers, without drawing it at full size: its
 * light and color on a small copy (Auto, matching exposures), a few
 * pixels at a place (the white balance dropper) and its levels counted (an
 * agent's `sample`). The copy is made once per flow and drawn by the render
 * worker as a photo of its own; the pixels are the ones the worker has
 * already.
 */

type Pixels = Awaited<ReturnType<PhotoPorts['measure']>>;
type Document = Pick<PhotoDocument, 'steps' | 'groups'>;

/** The long side of the copy drawn: twice over what is measured, fine enough for its layers. */
const COPY_SIDE = 1024;
/** Steps that only make the picture another size: the same light. */
const SIZES: ReadonlySet<string> = new Set(['layer:resize', 'layer:upscale']);
/** A channel this far from what it was (0–255) was drawn over, not rounded. */
const CHANGED = 6;
/** The photo's own pixels read round a place, each way. */
const REACH = 2;

function pixelsOf(
  picture: ImageBitmap,
  width = picture.width,
  height = picture.height,
  [x, y] = [0, 0],
): Pixels {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No 2D canvas to measure the photo on.');
  context.drawImage(picture, -x, -y);
  return {
    width,
    height,
    data: context.getImageData(0, 0, width, height).data,
  };
}

/** The pictures of an open photo as the worker has them, let go of once `read` is done. */
async function withFrames<T>(
  photoId: string,
  keys: readonly string[],
  options: { maxSide?: number },
  read: (pictures: ImageBitmap[]) => T | Promise<T>,
): Promise<T> {
  const pictures = await Promise.all(
    keys.map((key) =>
      renderEngine.frame(photoId, key, { ...options, preview: true }),
    ),
  );
  try {
    return await read(pictures);
  } finally {
    for (const picture of pictures) picture.close();
  }
}

/** The key of the picture step `index` of a photo starts from. */
const before = (steps: readonly Step[], index: number) =>
  steps[index - 1]?.id ?? 'source';

/** The photo once what it shows is what its document says. */
async function shownPhoto(photoId: string): Promise<Photo> {
  const store = usePhotoStore.getState;
  if (
    store().computing[photoId] ||
    store().results[photoId]?.output === undefined
  ) {
    await store().computePhoto(photoId);
  }
  const photo = store().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  return photo;
}

/**
 * How much of each pixel of a measured picture counts, where cutouts and
 * fills by a model were made on the open photo: none of what they drew, the
 * rest by how much of it they left. Read from the pictures the worker has
 * of them, so no model runs.
 */
async function countedBy(
  photoId: string,
  steps: readonly Step[],
  made: readonly Step[],
  { width, height }: Pixels,
): Promise<Float32Array> {
  const counted = new Float32Array(width * height).fill(1);
  for (const step of made) {
    const keys = [before(steps, steps.indexOf(step)), step.id];
    await withFrames(
      photoId,
      keys,
      { maxSide: Math.max(width, height) },
      (two) => {
        const [was, now] = two.map((picture) => {
          // The same picture at another size (a resize), or a pixel off.
          const canvas = new OffscreenCanvas(width, height);
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context)
            throw new Error('No 2D canvas to measure the photo on.');
          context.drawImage(picture, 0, 0, width, height);
          return context.getImageData(0, 0, width, height).data;
        });
        for (let p = 0; p < counted.length; p++) {
          const i = p * 4;
          const drawn = [0, 1, 2].some(
            (c) => Math.abs(was[i + c] - now[i + c]) > CHANGED,
          );
          counted[p] *= drawn || !was[i + 3] ? 0 : now[i + 3] / was[i + 3];
        }
      },
    );
  }
  return counted;
}

/** Canvas steps that move nothing: Camera RAW, and the noise reduction on the photo's side. */
const STILL: ReadonlySet<string> = new Set([RAW_TOOL, DENOISE_TOOL]);

/** Whether the canvas steps of a document that move the picture are the photo's own: the same places. */
function sameCanvas(document: Document, photo: Photo): boolean {
  const canvas = ({ steps }: Document) =>
    steps.filter(
      (step) => stepZone(step) === 'canvas' && !STILL.has(step.toolId),
    );
  const [a, b] = [canvas(document), canvas(photo)];
  return a.length === b.length && a.every((step, i) => step === b[i]);
}

let measured = 0;

/**
 * Measures documents of an open photo (`PhotoPorts.measure`): each drawn on
 * one small copy of the photo as opened.
 */
export function measurerOf(photoId: string): PhotoPorts['measure'] {
  let copy: Promise<Blob> | null = null;
  const makeCopy = () => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) throw new Error(`There is no photo ${photoId}.`);
    void renderEngine.open(photoId, photo.source.blob);
    return withFrames(
      photoId,
      ['source'],
      { maxSide: COPY_SIDE },
      ([small]) => {
        const canvas = new OffscreenCanvas(small.width, small.height);
        canvas.getContext('2d')?.drawImage(small, 0, 0);
        // What is clear stays clear, whatever the photo's own file is.
        return canvasToBlob(canvas, 'image/png');
      },
    );
  };
  return async (document, longestSide) => {
    // The photos its steps show, as they are now.
    for (const id of stepRefs(document.steps)) {
      await usePhotoStore.getState().computePhoto(id);
    }
    const store = usePhotoStore.getState();
    const own = new Set(store.photos[photoId]?.steps);
    let made = document.steps.filter(
      (step) => step.enabled && own.has(step) && cutOrFilled(step),
    );
    if (made.length) {
      const photo = await shownPhoto(photoId);
      if (!sameCanvas(document, photo)) made = [];
    }
    const steps = document.steps.filter(
      (step) => !made.includes(step) && !SIZES.has(step.toolId),
    );
    copy ??= makeCopy();
    const pixels = await drawn(await copy, { ...document, steps }, longestSide);
    if (!made.length) return pixels;
    const counted = await countedBy(
      photoId,
      usePhotoStore.getState().photos[photoId]?.steps ?? [],
      made,
      pixels,
    );
    for (let p = 0; p < counted.length; p++) {
      pixels.data[p * 4 + 3] *= counted[p];
    }
    return pixels;
  };
}

/** A document drawn on a picture by the worker, apart from every open photo. */
async function drawn(
  picture: Blob,
  document: Document,
  maxSide: number,
): Promise<Pixels> {
  measured += 1;
  const id = `measure:${measured}`;
  void renderEngine.open(id, picture);
  let failed: string | undefined;
  try {
    await renderEngine.run(
      id,
      jobsOf(document),
      {
        onStep: () => {},
        // Without its Camera RAW it would be another photo's light.
        onUndrawn: (steps) => {
          failed = steps.find(
            ({ stepId }) =>
              document.steps.find((step) => step.id === stepId)?.toolId ===
              RAW_TOOL,
          )?.why;
        },
        onOutput: () => {},
        onStatus: () => {},
      },
      { preview: false },
    );
    if (failed) throw new Error(failed);
    const last = document.steps.at(-1)?.id ?? 'source';
    const shown = await renderEngine.frame(id, last, { maxSide });
    try {
      return pixelsOf(shown);
    } finally {
      shown.close();
    }
  } finally {
    renderEngine.close(id);
  }
}

/** Steps that take noise away or sharpen: a few pixels' mean is the same under them. */
const DETAIL: ReadonlySet<string> = new Set([
  DENOISE_TOOL,
  NOISE_TOOL,
  SHARPEN_TOOL,
]);

/**
 * The step whose picture says what color a place is after step `after`,
 * while AI noise reduction is still at work under it: the one under that,
 * as long as nothing but detail comes between, so no one waits minutes for
 * the mean of a few pixels. Undefined when none is at work.
 */
function underWork(
  photo: Photo,
  after: string | null,
): { key: string | null } | undefined {
  if (!usePhotoStore.getState().progress[photo.id]) return undefined;
  const { steps } = photo;
  const at = steps.findIndex(
    (step) => step.toolId === DENOISE_TOOL && isStepOn(photo, step),
  );
  const end = steps.findIndex(({ id }) => id === after);
  if (at < 0) return undefined;
  const only = steps
    .slice(at, end + 1)
    .every((step) => DETAIL.has(step.toolId) || !isStepOn(photo, step));
  return { key: end >= at && only ? (steps[at - 1]?.id ?? null) : after };
}

/** Which part of a picture that large is read. */
type PartOf = (of: Size) => {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * Parts of the picture an open photo has after a step, from the one the
 * worker has. `draft`, a document that is not the photo's own (an agent's
 * proposal), is drawn up to that step instead.
 */
async function partsOf(
  photoId: string,
  parts: readonly PartOf[],
  after: string | null,
  draft?: Document,
): Promise<PixelsAround[]> {
  const now = usePhotoStore.getState().photos[photoId];
  const work = now && underWork(now, after);
  const photo = work ? now : await shownPhoto(photoId);
  if (draft && draft.steps !== photo.steps) {
    const end = draft.steps.findIndex((step) => step.id === after) + 1;
    const { data, ...of } = await documentPixels(
      photo.source.blob,
      { ...draft, steps: draft.steps.slice(0, end) },
      Number.POSITIVE_INFINITY,
      photoId,
    );
    const { width, height } = of;
    return parts.map((part) => {
      const box = part({ width, height });
      const out = new Uint8ClampedArray(box.width * box.height * 4);
      for (let row = 0; row < box.height; row++) {
        const start = ((box.y + row) * width + box.x) * 4;
        out.set(
          data.subarray(start, start + box.width * 4),
          row * box.width * 4,
        );
      }
      return { ...box, data: out, of: { width, height } };
    });
  }
  const key = work ? work.key : after;
  return withFrames(photoId, [key ?? 'source'], {}, ([picture]) => {
    const of = { width: picture.width, height: picture.height };
    return parts.map((part) => {
      const box = part(of);
      const { data } = pixelsOf(picture, box.width, box.height, [box.x, box.y]);
      return { ...box, data, of };
    });
  });
}

/** The pixels round a place of an open photo (`PhotoPorts.patch`). */
export async function patchOf(
  photoId: string,
  at: { x: number; y: number },
  after: string | null,
  draft?: Document,
): Promise<Pixels> {
  // At least the photo's own pixels, also where only its preview is here.
  const side = 2 * REACH + 1;
  const [part] = await partsOf(
    photoId,
    [
      ({ width, height }) => {
        const from = (share: number, size: number) =>
          Math.min(Math.max(0, Math.floor(share * size) - REACH), size - 1);
        const [x, y] = [from(at.x, width), from(at.y, height)];
        return {
          x,
          y,
          width: Math.min(side, width - x),
          height: Math.min(side, height - y),
        };
      },
    ],
    after,
    draft,
  );
  const { width, height, data } = part;
  return { width, height, data };
}

/** Squares of its pixels round some places of it (`PhotoPorts.around`). */
export const aroundOf = (
  photoId: string,
  places: readonly { x: number; y: number; share: number }[],
  after: string | null,
  draft?: Document,
): Promise<PixelsAround[]> =>
  partsOf(
    photoId,
    places.map(({ x, y, share }) => ({ width, height }: Size) => {
      const half = Math.max(8, (share * Math.min(width, height)) / 2);
      const from = (at: number, size: number) =>
        Math.min(size - 1, Math.max(0, Math.floor(at * size - half)));
      const to = (at: number, size: number) =>
        Math.min(size, Math.max(1, Math.ceil(at * size + half)));
      const [left, top] = [from(x, width), from(y, height)];
      return {
        x: left,
        y: top,
        width: Math.max(1, to(x, width) - left),
        height: Math.max(1, to(y, height) - top),
      };
    }),
    after,
    draft,
  );

/**
 * The levels of an open photo's picture as step `after` leaves it (its id;
 * `source`: the photo as opened), counted from the one the worker has:
 * what the histogram shows once the photo is at rest. What was edited is
 * calculated first, and a preview isn't counted.
 */
export async function levelsOf(
  photoId: string,
  after: string,
  longestSide: number,
): Promise<{ frame: Size; levels: LevelCounts }> {
  await shownPhoto(photoId);
  const { levels, width, height } = await renderEngine.count(photoId, {
    key: after,
    side: longestSide,
    whole: true,
  });
  if (!levels) throw new Error('The photo could not be counted.');
  return { frame: { width, height }, levels };
}

/** Read this large on the long side, to tell whether the photo as opened is one color. */
const OPENED_SIDE = 1024;

/** The levels of the photo as it was opened (`PhotoPorts.openedLevels`): none of its steps are waited for. */
export async function openedLevelsOf(photoId: string): Promise<LevelCounts> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  void renderEngine.open(photoId, photo.source.blob);
  const { levels } = await renderEngine.count(photoId, {
    key: 'source',
    side: OPENED_SIDE,
    whole: true,
  });
  if (!levels) throw new Error('The photo could not be counted.');
  return levels;
}
