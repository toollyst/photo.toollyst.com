import { jobsOf, ownIndex, ownStep } from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import { partReaches, previewScaleOf } from '@photo/engine';
import { stepName } from '@photo/engine-tools';

/**
 * Why a value dragged at 100 % shows a little soft until it is let go: a
 * layer over it, or a value of one, that can't be drawn where the view is
 * alone (`partReaches`), so the photo's smaller copy shows meanwhile. In
 * English; null when it shows as it is, as on a photo small enough.
 */
export type Soft = {
  layer: string;
  /** What of it: the value's name, or that it has a mask. */
  value?: string;
  masked?: true;
};

/** Said once for a photo as it is, as text: the same one draws nothing again. */
const known = new WeakMap<Photo, Map<string, string>>();

/** Where the lowest of the photo's own layers of these kinds is, or where the last of them would be. */
function lowestOf(photo: Photo, tools: readonly string[]): number {
  const there = tools.flatMap((toolId) => {
    const step = ownStep(photo, toolId);
    return step?.enabled ? [photo.steps.indexOf(step)] : [];
  });
  return there.length
    ? Math.min(...there)
    : ownIndex(photo, tools[tools.length - 1]);
}

function softOf(photo: Photo, of: SoftOf): Soft | null {
  if (previewScaleOf(photo.source) >= 1) return null;
  const from =
    'laid' in of
      ? photo.steps.findIndex(({ id }) => id === of.laid)
      : lowestOf(photo, of.own);
  return from < 0 ? null : softFrom(photo, from);
}

/** The same of a picture the photo would make with other steps: from the first that isn't the photo's. */
export function softIn(
  photo: Photo,
  { steps, groups }: Pick<Photo, 'steps' | 'groups'>,
): Soft | null {
  const from = steps.findIndex((step, i) => step !== photo.steps[i]);
  return softFrom({ ...photo, steps, groups }, from < 0 ? steps.length : from);
}

/** The first layer from `from` on that can't be drawn on a part, or null. */
function softFrom(photo: Photo, from: number): Soft | null {
  const { steps } = photo;
  const above = new Set(steps.slice(from).map(({ id }) => id));
  const jobs = jobsOf(photo).filter(({ id }) => above.has(id));
  const reaches = partReaches(jobs, 0, photo.source);
  if (!('blocked' in reaches)) return null;
  const { stepId, because, value } = reaches.blocked;
  const step = steps.find(({ id }) => id === stepId);
  const layer =
    (because === 'board' && step?.groupId
      ? photo.groups[step.groupId]?.name
      : undefined) ??
    (step && stepName(step)) ??
    '';
  return {
    layer,
    ...(value ? { value } : {}),
    ...(because === 'mask' ? { masked: true } : {}),
  };
}

/** Whose values are dragged: the photo's own of these kinds, the lowest of them, or a layer's. */
export type SoftOf = { own: readonly string[] } | { laid: string };

export function useSoftBecause(
  photoId: string,
  of: SoftOf,
  on: boolean,
): Soft | null {
  const name = JSON.stringify(of);
  const said = usePhotoStore((s) => {
    const photo = on ? s.photos[photoId] : undefined;
    if (!photo) return 'null';
    let found = known.get(photo);
    if (!found) {
      found = new Map();
      known.set(photo, found);
    }
    let soft = found.get(name);
    if (soft === undefined) {
      soft = JSON.stringify(softOf(photo, of));
      found.set(name, soft);
    }
    return soft;
  });
  return JSON.parse(said);
}
