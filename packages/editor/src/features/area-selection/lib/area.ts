import {
  type AreaChange,
  type AreaFill,
  type AreaRetouch,
  areaJob,
  areaRetouchFlow,
  calculations,
  clearArea,
  clipTo,
  copyFlow,
  cropToSelectionFlow,
  deleteChannel as deleteSaved,
  eraseFlow,
  featherArea,
  fillFlow,
  loadChannel,
  type MagneticLassoInput,
  magneticLassoFlow,
  maskFlow,
  modifyArea,
  releaseClip,
  renameChannel as renameSaved,
  type StrokeLocation,
  saveChannel,
  selectionPathFlow,
  selectArea as selectShape,
  strokeSelectionFlow,
  transformSelection as transformArea,
} from '@photo/doc';
import type {
  AreaModify,
  AreaReport,
  AreaShape,
  AreaTransform,
} from '@photo/engine';

import {
  areaPixels,
  commitFlow,
  type FlowOutcome,
  type Photo,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * Area selections and clipping masks on the photos in the store: what a
 * screen calls (a click with the wand, a menu's Fill or Delete; what a hand
 * draws goes by `model/by-hand.ts`). Each is a pure edit of @photo/doc; the ones
 * that need pixels drawn first are its flows over this window's ports
 * (`photoPorts`), as the agent's tools are (editor-ai).
 */

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/**
 * The selection of a photo as it is now, drawn as a mask over the picture
 * (opaque inside, soft edge and all), as a file: what is measured. The line
 * round it on the screen is `useSelectionMask`'s. Null when nothing is
 * selected or the area is empty.
 */
export async function selectionMask(
  photoId: string,
): Promise<AreaReport | null> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = photoOf(photoId);
  const job = photo ? areaJob(photo) : null;
  return job ? areaPixels(photoId, job) : null;
}

/** Selects a shape: in place of the selection, or added, subtracted or intersected. */
export const selectArea = (
  photoId: string,
  shape: AreaShape,
  change: AreaChange = 'replace',
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => selectShape(photo, shape, change)) !== undefined;

/** Sets the selection's soft edge, % of the picture's shorter side. */
export const featherSelection = (photoId: string, feather: number) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => featherArea(photo, feather)) !== undefined;

/**
 * Changes the selection as a whole: Select › Modify (expand, contract,
 * border, smooth), Grow, Similar, or Select and Mask's refined edge.
 */
export const modifySelection = (photoId: string, change: AreaModify) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => modifyArea(photo, change)) !== undefined;

/**
 * Moves, scales, turns or slants the selection's edge (Select › Transform
 * Selection), not the pixels in it, in the picture's pixels.
 */
export function transformSelection(photoId: string, transform: AreaTransform) {
  const { frame } = photoPorts(photoId);
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => transformArea(photo, transform, frame)) !==
    undefined
  );
}

/** Selects nothing. */
export const deselect = (photoId: string) =>
  usePhotoStore.getState().edit(photoId, clearArea) !== undefined;

/**
 * Makes the selection the mask of layers `ids` (manual layers, or layers by
 * group id), in place of theirs. The ids of the steps masked; null when
 * nothing is selected or none can hold a mask.
 */
export async function maskFromSelection(
  photoId: string,
  ids: string[],
): Promise<string[] | null> {
  const photo = photoOf(photoId);
  if (!photo) return null;
  const outcome = commitFlow(
    photoId,
    await maskFlow(photo, ids, photoPorts(photoId)),
  );
  toldChanged(outcome);
  return outcome.done ? outcome.result : null;
}

/**
 * Fills the selection with a color on a new layer on top: a vector path
 * when it is outlines, else a masked color fill; or, as Photoshop's Fill
 * dialog, with a pattern, a mode and an opacity (`fill`). The new step's
 * id; null when nothing is selected.
 */
export async function fillSelection(
  photoId: string,
  fill: string | AreaFill,
): Promise<string | null> {
  const photo = photoOf(photoId);
  if (!photo) return null;
  const outcome = commitFlow(
    photoId,
    await fillFlow(photo, fill, photoPorts(photoId)),
  );
  toldChanged(outcome);
  return outcome.done ? outcome.result : null;
}

/**
 * Photoshop's Edit › Stroke: a band `width` pixels wide along the
 * selection's edge, inside, centered or outside, in `color` on a new layer;
 * the selection stays. The new step's id; null when nothing is selected.
 */
export async function strokeSelection(
  photoId: string,
  stroke: { width: number; color: string; location?: StrokeLocation },
): Promise<string | null> {
  const photo = photoOf(photoId);
  if (!photo) return null;
  const outcome = commitFlow(
    photoId,
    await strokeSelectionFlow(photo, stroke, photoPorts(photoId)),
  );
  toldChanged(outcome);
  return outcome.done ? outcome.result : null;
}

/**
 * The selection's edge as a path layer, its points to be edited, off it by
 * no more than `within` pixels; the selection stays. The new step's id;
 * null when nothing is selected.
 */
export async function selectionToPath(
  photoId: string,
  look: { within?: number; width: number; color: string },
): Promise<string | null> {
  const photo = photoOf(photoId);
  if (!photo) return null;
  const outcome = commitFlow(
    photoId,
    await selectionPathFlow(photo, look, photoPorts(photoId)),
  );
  toldChanged(outcome);
  return outcome.done ? outcome.result : null;
}

/**
 * Content-Aware Fill or Move of the selection: a content-aware fill (the
 * remove model or the texture around) or a patch layer whose mask is the
 * selection, which stays. The new step's id; null when nothing is selected.
 */
export async function retouchSelection(
  photoId: string,
  use: AreaRetouch,
): Promise<string | null> {
  const photo = photoOf(photoId);
  if (!photo) return null;
  const outcome = commitFlow(
    photoId,
    await areaRetouchFlow(photo, use, photoPorts(photoId)),
  );
  toldChanged(outcome);
  return outcome.done ? outcome.result : null;
}

/**
 * Photoshop's Magnetic Lasso: the points clicked joined along the edges
 * near them and selected as a lasso (replacing the selection, or combined
 * with it). False when there was nothing to select or the photo changed.
 */
export async function magneticLasso(
  photoId: string,
  input: MagneticLassoInput,
): Promise<boolean> {
  const photo = photoOf(photoId);
  if (!photo) return false;
  const outcome = commitFlow(
    photoId,
    await magneticLassoFlow(photo, input, photoPorts(photoId)),
  );
  toldChanged(outcome);
  return outcome.done;
}

/** How using the selection with pixels went. */
export type AreaOutcome =
  | { done: true; stepId: string | null }
  /** Nothing selected, not Pixels, nothing inside, or the photo changed meanwhile. */
  | { done: false; reason: 'cannot' | 'empty' | 'changed' };

const areaOutcome = (outcome: FlowOutcome<string | null>): AreaOutcome => {
  if (outcome.done) return { done: true, stepId: outcome.result };
  toldChanged(outcome);
  const { problem } = outcome.problem;
  return {
    done: false,
    reason: problem === 'empty' || problem === 'changed' ? problem : 'cannot',
  };
};

/**
 * Deletes the selection from a Pixels layer (Delete in Photoshop). With
 * nothing left, the layer's pixels go (`stepId` null).
 */
export async function deleteInSelection(
  photoId: string,
  stepId: string,
): Promise<AreaOutcome> {
  const photo = photoOf(photoId);
  if (!photo) return { done: false, reason: 'cannot' };
  return areaOutcome(
    commitFlow(photoId, await eraseFlow(photo, stepId, photoPorts(photoId))),
  );
}

/**
 * Copies the selection to a new Pixels layer (Layer via Copy, ⌘J): what
 * shows, or one layer alone (`from`, a step or a layer's group id), above it.
 */
export async function copySelection(
  photoId: string,
  from?: string,
): Promise<AreaOutcome> {
  const photo = photoOf(photoId);
  if (!photo) return { done: false, reason: 'cannot' };
  return areaOutcome(
    commitFlow(photoId, await copyFlow(photo, from, photoPorts(photoId))),
  );
}

/**
 * Photoshop's Image › Crop: the canvas cut to the box round the selection,
 * the layers kept on their pixels and the selection where it was. One undo.
 */
export async function cropToSelection(photoId: string): Promise<AreaOutcome> {
  const photo = photoOf(photoId);
  if (!photo) return { done: false, reason: 'cannot' };
  return areaOutcome(
    commitFlow(photoId, await cropToSelectionFlow(photo, photoPorts(photoId))),
  );
}

/**
 * Clips layers `ids` by `by` (⌥⌘G): they show only where it draws, or with
 * `brightness` as much as it is light (an opacity mask). `hide` hides `by`
 * so it only clips. The ids of the steps clipped; null when none.
 */
export const clipLayers = (
  photoId: string,
  ids: string[],
  by: string,
  hide = false,
  brightness = false,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => clipTo(photo, { ids, by, hide, brightness })) ??
  null;

/** Releases layers `ids` from their clips, and what is clipped by them. */
export const releaseClips = (photoId: string, ids: string[]) =>
  usePhotoStore.getState().edit(photoId, (photo) => releaseClip(photo, ids)) ??
  null;

/**
 * Select › Save Selection: as a new channel (named, or the next Alpha) or
 * into a channel, combined by `change`. The channel's id; undefined with
 * nothing selected.
 */
export const saveSelection = (
  photoId: string,
  options: { name?: string; into?: string; change?: AreaChange } = {},
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => saveChannel(photo, options));

/** Select › Load Selection: a saved channel as the selection, or into it. */
export const loadSelection = (
  photoId: string,
  channelId: string,
  change: AreaChange = 'replace',
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => loadChannel(photo, channelId, change)) !==
  undefined;

export const renameChannel = (
  photoId: string,
  channelId: string,
  name: string,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => renameSaved(photo, channelId, name)) !==
  undefined;

export const deleteChannel = (photoId: string, channelId: string) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => deleteSaved(photo, channelId)) !== undefined;

/**
 * Image › Calculations: one source's mask blended onto another's (color
 * channels, saved channels, the selection) as a new channel (its id) or
 * as the selection. Undefined when a source is missing.
 */
export const calculate = (
  photoId: string,
  options: Parameters<typeof calculations>[1],
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => calculations(photo, options));
