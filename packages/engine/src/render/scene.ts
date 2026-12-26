import type { Homography } from '../core/placement';
import type { LayerData, Size } from '../core/types';
import { getLayerSpec, layerIs } from '../layers';
import { canvasMapOf, mapThrough, SAME_PLACE } from '../layers/canvas-map';
import { readsNear } from './part-rules';
import type { StepJob } from './protocol';

/*
 * What the photo shows, as it was taken: its own picture (Camera RAW, the
 * noise taken out, the lens), under what crops and turns it and what is
 * laid over it. How far things are is asked of that, so it is the same
 * after a crop, a turn or a change of color, and no model looks again. A
 * layer that may put something there, take it away or move it makes it
 * another scene: then the picture the layer is drawn on is asked instead.
 * Pure: the document's jobs in, numbers out.
 */

/** How many of a photo's jobs, from the first, draw the photo itself. */
export function photoSideOf(jobs: readonly StepJob[]): number {
  const at = jobs.findIndex((job) => !job.photoSide);
  return at < 0 ? jobs.length : at;
}

/** Where a picture lies on another: places (0–1) on it to places on that, and how large that is. */
type Lying = { map: Homography; size: Size };

/**
 * Where the photo's own picture lies on what the job at `at` is drawn on
 * (one more than there are: what they leave): a map of places on it to
 * places on that, both 0–1, and how large that is. `size`: the photo's.
 * Null when what is between them makes another scene of it, or moves it
 * where only drawing tells.
 */
export const sceneUnder = (
  jobs: readonly StepJob[],
  at: number,
  size: Size,
): Lying | null =>
  underAt(jobs, at, size, ({ kind }) => layerIs(kind, 'keepsScene'));

/**
 * The same, of the photo's own pixels: null when anything but crops, turns
 * and retouching is between them, so its colors are those the job at `at`
 * is drawn on wherever no retouching is. A copying stroke reads past the
 * cropped picture's edges there (`past-edges.ts`).
 */
export const photoUnder = (
  jobs: readonly StepJob[],
  at: number,
  size: Size,
): Lying | null => underAt(jobs, at, size, isRetouch);

const isRetouch = ({ kind }: LayerData) => layerIs(kind, 'retouch');

/**
 * Kinds that change no color, but by where a place lies on the canvas or
 * only from pixel to pixel: they say nothing of what is off it.
 */
const NO_COLOR: ReadonlySet<string> = new Set(['vignette', 'grain', 'denoise']);

/**
 * The same with color layers between as well, and those (`through`), in
 * their order: they make of a part of the photo's own pixels that a crop
 * cut off what the job at `at` would have there. Null when one of them
 * has to see all of its picture, or has a mask.
 */
export function colorsUnder(
  jobs: readonly StepJob[],
  at: number,
  size: Size,
): (Lying & { through: StepJob[] }) | null {
  const lies = underAt(
    jobs,
    at,
    size,
    (layer, on) => isRetouch(layer) || readsNear(layer, on),
  );
  if (!lies) return null;
  const isColor = ({ kind }: LayerData) =>
    getLayerSpec(kind)?.role === 'pixel' &&
    !layerIs(kind, 'retouch') &&
    !NO_COLOR.has(kind);
  const through = jobs
    .slice(photoSideOf(jobs), at)
    .map((job) => ({ ...job, layers: job.layers.filter(isColor) }))
    .filter(({ enabled, layers }) => enabled && layers.length > 0);
  return { ...lies, through };
}

function underAt(
  jobs: readonly StepJob[],
  at: number,
  size: Size,
  /** Whether what a layer draws on a picture of this size may be between them. */
  passes: (layer: LayerData, on: Size) => boolean,
): Lying | null {
  if (jobs[at]?.board) return null;
  let all: Homography = SAME_PLACE;
  let on = size;
  for (const { enabled, board, layers } of jobs.slice(photoSideOf(jobs), at)) {
    if (!enabled) continue;
    if (board) return null;
    for (const layer of layers) {
      const role = getLayerSpec(layer.kind)?.role;
      if (role === 'output' || passes(layer, on)) continue;
      const next = role === 'geometry' ? canvasMapOf(layer, on) : null;
      if (!next) return null;
      all = mapThrough(next.map, all);
      on = next.size;
    }
  }
  return {
    map: mapThrough(
      [1 / on.width, 0, 0, 0, 1 / on.height, 0, 0, 0, 1],
      mapThrough(all, [size.width, 0, 0, 0, size.height, 0, 0, 0, 1]),
    ),
    size: on,
  };
}
