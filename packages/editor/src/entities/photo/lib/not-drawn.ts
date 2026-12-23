import {
  groupChain,
  isStepOn,
  type PhotoDocument,
  type Step,
  stepRefs,
} from '@photo/doc';
import type { StepFailure, StepJob } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { useMemo } from 'react';

import { msg, translate } from '../../../shared/i18n';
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
  /** In English when it is a tool's name; a layer's own name as the person wrote it. */
  layer: string;
  why: string;
  /** The open photo it is on: another than the one saved, when that one shows it. */
  photoId?: string;
  photo?: string;
};

type Drawn = Pick<PhotoDocument, 'steps' | 'groups'>;

/** The group a step is in that is in no other: the layer the stack lists first. */
const outermost = (document: Drawn, step: Step) =>
  step.groupId
    ? (groupChain(document.groups, step.groupId).at(-1) ?? step.id)
    : step.id;

/** A step as the layer stack names it: its layer's name, or its tool's. */
const nameOf = (document: Drawn, step: Step) =>
  (step.groupId && document.groups[step.groupId]?.name) ||
  getTool(step.toolId)?.name ||
  msg('Layer');

/**
 * The layers of `document` that are on and weren't drawn, from what the
 * run said of each step (`whyOf`). The steps of a layer after one that
 * failed carry its failure with them (each reports the layer so far), so a
 * layer says each reason once, of the first step that has it.
 */
export function undrawnOf(
  document: Drawn,
  whyOf: (stepId: string) => string | undefined,
  /** Hidden ones too: a file that carries them hidden (a PSD), a frame that shows them. */
  { hidden = false }: { hidden?: boolean } = {},
): Pick<NotDrawn, 'stepId' | 'layer' | 'why'>[] {
  const said = new Set<string>();
  return document.steps.flatMap((step) => {
    const why = whyOf(step.id);
    if (!why || (!hidden && !isStepOn(document, step))) return [];
    const key = JSON.stringify([outermost(document, step), why]);
    if (said.has(key)) return [];
    said.add(key);
    return [{ stepId: step.id, layer: nameOf(document, step), why }];
  });
}

/** What the last run said of a step that failed. */
export const failureIn =
  (results: PhotoResults | undefined) =>
  (stepId: string): string | undefined =>
    results?.steps[stepId]?.error;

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
    if (results[id]?.failed) again.add(id);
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
 * The layers missing from the open photo's picture, as it changes: what
 * the export panel says before a file is made.
 */
export function useNotDrawn(photoId: string): NotDrawn[] {
  const photos = usePhotoStore((s) => s.photos);
  const results = usePhotoStore((s) => s.results);
  return useMemo(
    () => missingFrom([photoId], photos, results),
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
  constructor(layers: readonly NotDrawn[]) {
    const [first] = layers;
    const values = { layer: first.layer, why: first.why };
    super(
      `“${values.layer}” couldn’t be drawn, so the pixels would be without it: ${values.why} Nothing changed.`,
    );
    this.name = 'LayersNotDrawn';
    this.said = translate(
      '“{layer}” couldn’t be drawn, so the pixels would be without it: {why}',
      { layer: translate(values.layer), why: translate(values.why) },
    );
  }
}

/** The ids of jobs and of all they draw again (clips, instances, artwork). */
const drawnIds = (jobs: readonly StepJob[]): string[] =>
  jobs.flatMap((job) => [
    job.id,
    ...Object.values(job.clips ?? {}).flatMap(drawnIds),
  ]);

/**
 * Gathers the steps of `photo` that drawing apart (its layers one by one,
 * its frames) said it couldn't draw: `failed` hears each time, `layers`
 * says them at the end, as `notDrawn` does.
 */
export function gatherNotDrawn(photo: Photo): {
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

/**
 * Throws `LayersNotDrawn` when any of `jobs`, steps of the open photo about
 * to be turned into pixels, couldn't be drawn in its last run: merged or
 * rasterized, that layer would be gone and its pixels not there; stamped or
 * copied, they would pass for the picture.
 */
export function mustDraw(photoId: string, jobs: readonly StepJob[]) {
  const ids = new Set(drawnIds(jobs));
  const lost = notDrawn(photoId).filter((each) => ids.has(each.stepId));
  if (lost.length) throw new LayersNotDrawn(lost);
}

/** What the person is told of a failure: its own words, or `otherwise`. */
export const failureSaid = (error: unknown, otherwise: string): string =>
  error instanceof PhotoNotMade || error instanceof LayersNotDrawn
    ? error.said
    : otherwise;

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
