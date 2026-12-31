import type {
  AnswerJob,
  AreaDraw,
  AreaModifyJob,
  AreaShapeJob,
  NoiseJob,
  Size,
  StepJob,
} from '@photo/engine';
import { onlyScales } from '../canvas/canvas-map';
import { wholeOf } from '../canvas/whole';
import type { PhotoDocument, Step } from '../document';
import { jobOf, runsModel } from '../jobs';
import { layerCanvas } from '../layers/layer-canvas';
import { CROP_TOOL } from '../photo/photo-side';
import { isStepOn, zoneSpans } from '../read';
import { answerJob, shownEnd } from './area';
import { edgeKept } from './area-edge';

/*
 * Where the noise of a picture is read from, for an edge to be found again
 * in it: from the photo with nothing cut off or turned, so the edge is the
 * same however it is cropped. That is what the crop tool draws, without what
 * a model makes: looking at a photo's noise is no reason to run one. Where
 * a model made any of it, it may have made more noise or less of it, so
 * then it is read from what shows, as cropped as that is.
 */

/** How large the photo is, and what only drawing told of its steps' (`layerCanvas`). */
export type PhotoSize = {
  source: Size;
  drawn?: (step: Step) => Size | null;
};

/** Where the noise of the picture `under` makes (all that shows, when left out) is read; null: from it. */
export function noiseJob(
  photo: PhotoDocument & { below?: string },
  under: readonly StepJob[] | undefined,
  { source, drawn }: PhotoSize,
): NoiseJob | null {
  const whole = wholeOf(photo, CROP_TOOL, source, drawn)?.photo;
  if (!whole) return null;
  const now = new Map(whole.steps.map((step) => [step.id, step]));
  // A mask's edge is found again in what is under its layer.
  const looked =
    under ?? (photo.below ? photo.steps.slice(0, shownEnd(photo)) : undefined);
  const seen = looked && new Set(looked.map(({ id }) => id));
  const [from, to] = zoneSpans(photo).canvas;
  let cut = false;
  const sizes = new Set<Step>();
  for (const [index, step] of photo.steps.entries()) {
    const other = now.get(step.id);
    if (other === step || !isStepOn(photo, step)) continue;
    if (seen && !seen.has(step.id)) continue;
    if (!other?.enabled && runsModel(photo, step)) return null;
    if (index < from || index >= to) continue;
    if (onlyScales(step)) sizes.add(step);
    else cut = true;
  }
  if (!cut) return null;
  const unsized = photo.steps.filter((step) => !sizes.has(step));
  const as = sizes.size ? layerCanvas(photo, source, drawn) : null;
  const was = as && layerCanvas({ ...photo, steps: unsized }, source, drawn);
  return {
    under: whole.steps
      .slice(0, zoneSpans(whole).layer[1])
      .filter((step) => !seen || seen.has(step.id))
      .map((step) => jobOf(whole, step)),
    by: was ? Math.min(1, as.width / was.width) : 1,
  };
}

/** Whether an edge is found again in the photo's own picture: not in a layer alone. */
const isOnPhoto = (change: AreaModifyJob) =>
  change.kind === 'edge' &&
  !change.jobs &&
  (change.radius > 0 ||
    !!change.strokes?.some(({ brush }) => brush === 'find'));

/**
 * An area as the worker draws it, with where the noise of what its edges are
 * found again in is read: the photo is the one it is drawn on.
 */
export function withNoise<Draw extends AreaDraw>(
  photo: PhotoDocument & { below?: string },
  area: Draw,
  size: PhotoSize,
): Draw {
  const change = (each: AreaModifyJob): AreaModifyJob => {
    if (each.kind !== 'edge' || !isOnPhoto(each)) return each;
    const noise = noiseJob(photo, each.under, size);
    return noise ? { ...each, noise } : each;
  };
  const shape = (each: AreaShapeJob): AreaShapeJob => {
    switch (each.kind) {
      case 'area':
      case 'moved':
        return { ...each, area: withNoise(photo, each.area, size) };
      case 'calc':
        return {
          ...each,
          source: withNoise(photo, each.source, size),
          onto: withNoise(photo, each.onto, size),
        };
      default:
        return each;
    }
  };
  return {
    ...area,
    parts: area.parts.map((part) => ({ ...part, shape: shape(part.shape) })),
    ...(area.modify ? { modify: area.modify.map(change) } : {}),
  };
}

/** An ask of how much of what the selection's edge is found again in, or would be, is only noise. */
export function askNoise(
  photo: PhotoDocument & { below?: string },
  size: PhotoSize,
): AnswerJob {
  const own = (photo.area && edgeKept(photo.area)) ?? {};
  const job = answerJob(photo, { kind: 'noise' }, own);
  const from = job.look.jobs ? null : noiseJob(photo, job.look.under, size);
  return from ? { ...job, ask: { kind: 'noise', from } } : job;
}
