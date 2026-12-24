import { isStepOn, type PhotoDocument, type Step, stepRefs } from '@photo/doc';
import {
  photoRefs,
  plainText,
  type StepFailure,
  type StepJob,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { FileNotSaved, type NotSavedWhy } from '@photo/platform';
import { useMemo } from 'react';

import { msg, type Translate, translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import {
  type NotDrawnWords,
  notDrawnLayers,
  type Smaller,
} from '../../../shared/lib/smaller';
import { schedulePipeline, tryAgain } from '../model/pipeline';
import { usePhotoStore } from '../model/store';
import type { Photo, PhotoResults } from '../model/types';

/*
 * A layer the render worker couldn't draw (its model didn't load, a file
 * is missing) hands the picture through without it. The picture still
 * shows and still saves, so whoever makes a file of it says which layers
 * are not in it, and why: this is where they are found.
 */

/** A layer that is on but isn't in the picture, and why (as the worker says it, in English). */
export type NotDrawn = {
  stepId: string;
  /** The layer it is on, as the stack lists it: its group, or the step on its own. */
  layerId: string;
  /** In English when it is a tool's name; a layer's own name as the person wrote it. */
  layer: string;
  why: string;
  /** The open photo it is on: another than the one saved, when that one shows it. */
  photoId?: string;
  photo?: string;
};

type Drawn = Pick<PhotoDocument, 'steps' | 'groups'>;

/** A step as the layer stack names it: its layer's name, or its tool's. */
const nameOf = (document: Drawn, step: Step) =>
  (step.groupId && document.groups[step.groupId]?.name) ||
  getTool(step.toolId)?.name ||
  msg('Layer');

/**
 * The layers of `document` that are on and weren't drawn, from what the
 * run said of each step (`whyOf`): every one, so none is lost to a merge.
 * What is said of them says a layer's reason once (`eachOnce`).
 */
export function undrawnOf(
  document: Drawn,
  whyOf: (stepId: string) => string | undefined,
  /** Hidden ones too: a layer rasterized while hidden, a file that carries them hidden (a PSD), a frame that shows them. */
  { hidden = false }: { hidden?: boolean } = {},
): Pick<NotDrawn, 'stepId' | 'layerId' | 'layer' | 'why'>[] {
  return document.steps.flatMap((step) => {
    const why = whyOf(step.id);
    return why && (hidden || isStepOn(document, step))
      ? [
          {
            stepId: step.id,
            layerId: step.groupId ?? step.id,
            layer: nameOf(document, step),
            why,
          },
        ]
      : [];
  });
}

/** What the last run said of a step that failed. */
export const failureIn =
  (results: PhotoResults | undefined) =>
  (stepId: string): string | undefined =>
    results?.undrawn?.[stepId];

/**
 * The layers missing from the open photos' pictures, those of the photos
 * they show included, each once. As of their last runs: compute them first.
 */
export function notDrawn(photoIds: string | readonly string[]): NotDrawn[] {
  const { photos, results } = usePhotoStore.getState();
  return missingFrom([photoIds].flat(), photos, results);
}

function missingFrom(
  photoIds: readonly string[],
  photos: Record<string, Photo>,
  results: Record<string, PhotoResults>,
): NotDrawn[] {
  const seen = new Set<string>();
  const of = (photoId: string): NotDrawn[] => {
    const photo = photos[photoId];
    if (!photo || seen.has(photoId)) return [];
    seen.add(photoId);
    const own = undrawnOf(photo, failureIn(results[photoId])).map((each) => ({
      ...each,
      photoId,
      photo: photo.name,
    }));
    const on = photo.steps.filter((step) => isStepOn(photo, step));
    return [...own, ...stepRefs(on).flatMap(of)];
  };
  return photoIds.flatMap(of);
}

/**
 * Calculates again what failed in the open photo and in the photos it
 * shows: the layers that couldn't be drawn, and a calculation that failed
 * as a whole. Whether anything had failed.
 */
export function retryNotDrawn(photoId: string): boolean {
  const { photos, results } = usePhotoStore.getState();
  const again = new Set<string>();
  for (const { stepId, photoId: on } of notDrawn(photoId)) {
    if (!on) continue;
    tryAgain(stepId);
    again.add(on);
  }
  const shown = photos[photoId] ? stepRefs(photos[photoId].steps) : [];
  for (const id of [photoId, ...shown]) {
    if (results[id]?.failed || results[id]?.unmade) again.add(id);
  }
  for (const id of again) schedulePipeline(id);
  return again.size > 0;
}

/**
 * What failed in the open photos is calculated again when the network is
 * back: most layers that can't be drawn wait on a model or a font.
 */
export function retryWhenOnline(): () => void {
  const again = () => {
    for (const id of Object.keys(usePhotoStore.getState().photos)) {
      retryNotDrawn(id);
    }
  };
  window.addEventListener('online', again);
  return () => window.removeEventListener('online', again);
}

/**
 * The layers missing from the open photo's picture, as it changes, each
 * once for each reason: what the export panel says before a file is made.
 */
export function useNotDrawn(photoId: string): NotDrawn[] {
  const photos = usePhotoStore((s) => s.photos);
  const results = usePhotoStore((s) => s.results);
  return useMemo(
    () => [
      ...new Map(
        missingFrom([photoId], photos, results).map((each) => [
          JSON.stringify([each.photoId, each.layerId, each.why]),
          each,
        ]),
      ).values(),
    ],
    [photoId, photos, results],
  );
}

/** `layers`, each once: the same layer missing from every page or size is said once. */
export function eachOnce(layers: readonly NotDrawn[]): NotDrawn[] {
  const byKey = new Map(
    layers.map((each) => [
      JSON.stringify([each.photoId ?? '', each.layer, each.why]),
      each,
    ]),
  );
  return [...byKey.values()];
}

/**
 * What is said of a file made without `layers`, to the agent and to the
 * person; undefined when nothing is missing. Photos are named when the
 * file is of several (`photos`), or the layer is on another than its own.
 */
export function notDrawnSaid(
  layers: readonly NotDrawn[],
  { photos = false }: { photos?: boolean } = {},
): Smaller | undefined {
  const each = eachOnce(layers);
  const named = photos || new Set(each.map(({ photoId }) => photoId)).size > 1;
  return notDrawnLayers(
    each.map(
      ({ layer, why, photo }): NotDrawnWords => ({
        layer,
        why,
        ...(named && photo ? { photo } : {}),
      }),
    ),
  );
}

/** A photo whose calculation failed as a whole: there is no picture of its edits to save. */
export class PhotoNotMade extends Error {
  /** The same, in the person's language. */
  readonly said: string;
  constructor(photo: string, why: string) {
    super(`“${photo}” could not be calculated, so nothing was saved: ${why}`);
    this.name = 'PhotoNotMade';
    this.said = translate(
      '“{photo}” could not be calculated, so nothing was saved: {why}',
      { photo, why: translate(why) },
    );
  }
}

/** Layers that couldn't be drawn, about to be turned into pixels without them (a merge would lose them for good). */
export class LayersNotDrawn extends Error {
  readonly said: string;
  /** `on`: the photo the pixels are for; a layer of another is said with that one's name. */
  constructor(layers: readonly NotDrawn[], on?: string) {
    const [{ layer, why, photoId, photo }] = layers;
    const words = (t: Translate) =>
      photo && photoId !== on
        ? t(
            '“{layer}” of {photo} couldn’t be drawn, so the pixels would be without it: {why}',
            { layer: t(layer), photo: shortenMiddle(photo), why: t(why) },
          )
        : t(
            '“{layer}” couldn’t be drawn, so the pixels would be without it: {why}',
            { layer: t(layer), why: t(why) },
          );
    super(`${words(plainText)} Nothing changed.`);
    this.name = 'LayersNotDrawn';
    this.said = words(translate);
  }
}

/** Jobs and all they draw again (clips, instances, artwork). */
const drawnWith = (jobs: readonly StepJob[]): StepJob[] =>
  jobs.flatMap((job) => [
    job,
    ...Object.values(job.clips ?? {}).flatMap(drawnWith),
  ]);

/**
 * Throws `LayersNotDrawn` when any of `jobs`, about to be turned into
 * pixels on photo `photoId`, couldn't be drawn in its last run, or shows a
 * photo with a layer that couldn't be: merged or rasterized, that layer
 * would be gone and its pixels not there; stamped or copied, they would
 * pass for the picture. The steps of a `draft` (what an agent proposed) were
 * not run as they are: what draws them says those that fail
 * (`gatherNotDrawn`), but not those whose tool this app doesn't have, which
 * nothing draws.
 */
export function mustDraw(
  photoId: string,
  jobs: readonly StepJob[],
  { draft = false }: { draft?: boolean } = {},
) {
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  const drawn = drawnWith(jobs);
  const ids = new Set(drawn.map((job) => job.id));
  const known = new Set(
    photo?.steps.flatMap((step) => (getTool(step.toolId) ? [step.id] : [])),
  );
  const own = photo
    ? undrawnOf(photo, failureIn(results[photoId]))
        .filter(({ stepId }) => ids.has(stepId))
        .filter(({ stepId }) => !draft || !known.has(stepId))
        .map((each) => ({ ...each, photoId, photo: photo.name }))
    : [];
  const shown = drawn.flatMap((job) =>
    job.enabled ? photoRefs(job.layers) : [],
  );
  const lost = [...own, ...notDrawn(shown)];
  if (lost.length) throw new LayersNotDrawn(lost, photoId);
}

/**
 * Gathers the steps of `photo` that drawing apart (a bake, its layers one
 * by one, its frames) said it couldn't draw: `failed` hears each time, `layers` says them at the end,
 * as `notDrawn` does.
 */
export function gatherNotDrawn(photo: Drawn & Pick<Photo, 'id' | 'name'>): {
  failed: (steps: readonly StepFailure[]) => void;
  layers: () => NotDrawn[];
} {
  const why = new Map<string, string>();
  return {
    failed: (steps) => {
      for (const step of steps) why.set(step.stepId, step.why);
    },
    layers: () =>
      undrawnOf(photo, (id) => why.get(id), { hidden: true }).map((each) => ({
        ...each,
        photoId: photo.id,
        photo: photo.name,
      })),
  };
}

/** Why a file couldn't be saved, for the person. */
const NOT_SAVED: Record<NotSavedWhy, string> = {
  'no-room': msg(
    'There is not enough room left on the disk. Free some space, then try again.',
  ),
  'not-allowed': msg('That place can’t be written to. Save it somewhere else.'),
  unwritten: msg(
    'The file could not be written. What was there before is as it was.',
  ),
};

/** What the engine says when making a file stops: known words, said translated. */
const STOPPED: readonly string[] = [
  msg('Saving the pixels stopped. Try again.'),
  msg('The file could not be compressed. Try again.'),
  msg(
    'AVIF files are made with an encoder downloaded the first time, and it couldn’t be. Check the connection, then try again.',
  ),
  msg(
    'The AVIF encoder stopped before it was done: the picture may be too large for it.',
  ),
];

/** What the person is told of a failure: its own words, or `otherwise`. */
export function failureSaid(error: unknown, otherwise: string): string {
  if (error instanceof PhotoNotMade || error instanceof LayersNotDrawn) {
    return error.said;
  }
  if (error instanceof FileNotSaved) return translate(NOT_SAVED[error.why]);
  if (!(error instanceof Error)) return otherwise;
  // A part of a file being made, which the disk had no room to keep.
  if (error.name === 'NotReadableError') return translate(NOT_SAVED['no-room']);
  return STOPPED.includes(error.message) ? translate(error.message) : otherwise;
}

/**
 * An open photo with its latest edits calculated, and what they made.
 * Throws when it isn't open, and when its calculation failed: its last
 * picture is of older edits (or of none), which no file may pass off as
 * the photo as it is.
 */
export async function computedPhoto(photoId: string) {
  await usePhotoStore.getState().computePhoto(photoId);
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const made = results[photoId];
  if (made?.failed) throw new PhotoNotMade(photo.name, made.failed);
  return { photo, results: made };
}
