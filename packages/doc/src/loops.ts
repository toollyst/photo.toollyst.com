import {
  getLayerSpec,
  type LayerData,
  photoRefs,
  type StepJob,
} from '@photo/engine';

import type { PhotoDocument, Step } from './document';
import { jobsOf } from './jobs';
import { stepLayers } from './step-layers';

/*
 * Photos that show each other. A photo's picture may be made of other
 * photos' pictures, but never, in the end, of its own: what it showed would
 * hang on what was calculated when. An edit that would make such a loop is
 * refused (`loopThrough`); in one that is there all the same (an undo, a
 * project kept from before), the layers that make it are not drawn, in
 * every photo of it (`withoutLoops`), so the documents alone say the
 * picture.
 */

type Drawing = Pick<PhotoDocument, 'steps' | 'groups'>;

const shownIn = new WeakMap<readonly LayerData[], readonly string[]>();

/** The photos these layers put in the picture: not those only their file has (a PDF's pages). */
function shownBy(layers: readonly LayerData[]): readonly string[] {
  let ids = shownIn.get(layers);
  if (!ids) {
    ids = photoRefs(
      layers.filter((layer) => getLayerSpec(layer.kind)?.role !== 'output'),
    );
    shownIn.set(layers, ids);
  }
  return ids;
}

/** The photos the steps show, hidden ones' too. */
const pointedAt = (steps: readonly Step[]): string[] =>
  steps.flatMap((step) => shownBy(stepLayers(step) ?? []));

/** The photos a job draws, those of what it draws again (a clip, an instance) included. */
const jobShows = (job: StepJob): string[] =>
  job.enabled
    ? [
        ...shownBy(job.layers),
        ...Object.values(job.clips ?? {}).flatMap((jobs) =>
          jobs.flatMap(jobShows),
        ),
      ]
    : [];

const shows = new WeakMap<
  Step[],
  { groups: Drawing['groups']; ids: readonly string[] }
>();

/** The photos a document's picture is made of, read directly. */
function shownOn(document: Drawing): readonly string[] {
  const known = shows.get(document.steps);
  if (known?.groups === document.groups) return known.ids;
  const ids = pointedAt(document.steps).length
    ? [...new Set(jobsOf(document).flatMap(jobShows))]
    : [];
  shows.set(document.steps, { groups: document.groups, ids });
  return ids;
}

/**
 * The open photos whose pictures show `photoId`, directly or through
 * others, and `photoId` itself: a layer of it that shows one of them makes
 * a loop. Its own document is not looked at, so the answer holds for any
 * version of it (a proposal, a layer comp).
 */
export function photosShowing(
  open: Readonly<Record<string, Drawing>>,
  photoId: string,
): ReadonlySet<string> {
  const showing = new Set([photoId]);
  // A set is walked with what is added on the way.
  for (const shown of showing) {
    for (const [id, document] of Object.entries(open)) {
      if (!showing.has(id) && shownOn(document).includes(shown)) {
        showing.add(id);
      }
    }
  }
  return showing;
}

/**
 * The photo an edit from `before` to `after` starts to show that makes a
 * loop (`showing`: `photosShowing` of the photo edited); null when none
 * does. One the photo showed already is no reason to refuse other edits.
 */
export function loopThrough(
  before: Pick<PhotoDocument, 'steps'>,
  after: Pick<PhotoDocument, 'steps'>,
  showing: ReadonlySet<string>,
): string | null {
  const looping = pointedAt(after.steps).filter((id) => showing.has(id));
  if (!looping.length) return null;
  const had = new Set(pointedAt(before.steps));
  return looping.find((id) => !had.has(id)) ?? null;
}

/** The jobs with those that make a loop off, and the ids of those. */
export function withoutLoops(
  jobs: StepJob[],
  showing: ReadonlySet<string>,
): { jobs: StepJob[]; cut: string[] } {
  const cut: string[] = [];
  const kept = jobs.map((job) => {
    if (!jobShows(job).some((id) => showing.has(id))) return job;
    cut.push(job.id);
    return { ...job, enabled: false };
  });
  return { jobs: cut.length ? kept : jobs, cut };
}

/**
 * The other open photos, in order: what a layer that combines photos
 * starts with. `showing` are those that would make a loop, which only a
 * file takes (a PDF's pages).
 */
export type OtherPhotos = string[] & { showing?: ReadonlySet<string> };

export const otherPhotosOf = (
  order: readonly string[],
  open: Readonly<Record<string, Drawing>>,
  photoId: string,
): OtherPhotos =>
  Object.assign(
    order.filter((id) => id !== photoId),
    { showing: photosShowing(open, photoId) },
  );
