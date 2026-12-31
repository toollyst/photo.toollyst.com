import type { Placement, Size } from '../../core/types';
import { getLayerSpec } from '../../layers';
import { type BrushArt, threeDArtIds } from '../../layers/brushes';
import { letGoOf } from '../cache';
import type { StepJob } from '../protocol';
import { cutToDrawn } from '../screen/drawn';
import { jobRefs } from '../state';

/*
 * Worker only. A layer that is a picture (text, an image) laid on a 3D
 * object: drawn as large as it lands there, not as it lies on the photo, so
 * a small label is sharp on a large box; and kept, so turning the object
 * doesn't draw it again.
 */

/** The most pixels it is drawn in, and how many times larger at most. */
const PIXELS = 24_000_000;
const TIMES = 8;
/** Drawn larger only when it is to be this much. */
const WORTH = 1.15;

/** The last ones drawn, newest last. */
const kept = new Map<string, BrushArt>();
const KEPT = 4;

/** Whether what a layer draws is all its own: nothing of the photo under it, nor of another. */
const drawsAlone = (jobs: readonly StepJob[]) =>
  jobs.every(
    (job) =>
      !job.clips &&
      !jobRefs(job).length &&
      job.layers.every(({ kind, props }) => {
        const spec = getLayerSpec(kind);
        const mask = props.mask ?? 'none';
        return (
          !!spec && !spec.seesThrough && (mask === 'none' || mask === 'path')
        );
      }),
  );

/** How large (pixels, its longer side) artwork `id` lands on the 3D objects of a step; 0 when on none. */
function landsAt(step: StepJob, id: string, input: Size): number {
  let most = 0;
  for (const { props } of step.layers) {
    if (!threeDArtIds(props).includes(id)) continue;
    const placement = props.placement as Placement | undefined;
    if (!placement) continue;
    const share = (Number(props.threeDArtScale) || 100) / 100;
    most = Math.max(
      most,
      share *
        Math.max(
          placement.width * input.width,
          placement.height * input.height,
        ),
    );
  }
  return most;
}

/** What is drawn of a picture, cut out, in the pixels of one `by` times smaller. */
function cutOf(drawn: ImageBitmap, by: number): BrushArt | null {
  const cut = cutToDrawn(drawn);
  if (!cut) return null;
  const { x, y, width, height } = cut.box;
  return {
    bounds: { x: x / by, y: y / by, width: width / by, height: height / by },
    picture: cut.canvas,
  };
}

/**
 * The layer `id` a step draws, drawn alone (`draw`, so many times larger)
 * and cut to where it draws.
 */
export async function pictureArt(
  step: StepJob,
  id: string,
  input: Size,
  draw: (by: number) => Promise<ImageBitmap | null>,
): Promise<BrushArt | null> {
  const at = async (by: number) => {
    const drawn = await draw(by);
    if (!drawn) return null;
    try {
      return cutOf(drawn, by);
    } finally {
      letGoOf(drawn);
    }
  };
  const jobs = step.clips?.[id] ?? [];
  const lands = landsAt(step, id, input);
  if (!lands || !drawsAlone(jobs)) return at(1);
  const times = (own: BrushArt) =>
    Math.min(
      TIMES,
      lands / Math.max(own.bounds.width, own.bounds.height, 1),
      Math.sqrt(PIXELS / (input.width * input.height)),
    );
  const key = JSON.stringify([jobs, input.width, input.height]);
  const found = kept.get(key);
  // As sharp as it is to be now: the object may have been made larger.
  const sharp =
    found?.picture &&
    found.picture.width >= found.bounds.width * times(found) * 0.8;
  let art = sharp ? found : null;
  if (!art) {
    const flat = await at(1);
    if (!flat) return null;
    const by = times(flat);
    art = by > WORTH ? ((await at(by)) ?? flat) : flat;
  }
  kept.delete(key);
  kept.set(key, art);
  for (const oldest of kept.keys()) {
    if (kept.size <= KEPT) break;
    kept.delete(oldest);
  }
  return art;
}
