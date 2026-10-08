import {
  type AreaJob,
  type AreaReport,
  type AreaShape,
  combinePaths,
  renderEngine,
} from '@photo/engine';
import {
  type AreaChange,
  type AreaTools,
  areaFillFor,
  areaJob,
  areaMaskFor,
  clearArea,
  clipTo,
  copyArea,
  copyPlan,
  eraseInArea,
  erasePlan,
  featherArea,
  fillArea,
  invertArea,
  maskWithArea,
  releaseClip,
  selectArea as selectShape,
} from '@photo/engine-director';

import {
  addAsset,
  bakePixels,
  forgetAssets,
  layerFrame,
  type Photo,
  usePhotoStore,
} from '../../../entities/photo';
import { loadPaper } from '../../../shared/lib/paper';

/*
 * Area selections and clipping masks on the photos in the store: what a
 * screen calls (a marquee drag, a lasso, a click with the wand, a menu's
 * Fill or Delete). Each is a pure edit of @photo/engine-director, with the
 * pixels it needs drawn by the render worker first; the agent's tools do
 * the same through the window (editor-assistant).
 */

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/**
 * Draws an area (`areaJob`) as a mask over its picture in the render worker
 * and keeps it as an asset. Null when the area is empty.
 */
export async function areaAsset(
  photoId: string,
  job: AreaJob,
): Promise<string | null> {
  const report = await areaPixels(photoId, job);
  return report ? addAsset(report.blob) : null;
}

/** An area drawn as a mask over its picture (PNG), e.g. to outline it on screen. */
async function areaPixels(
  photoId: string,
  job: AreaJob,
): Promise<AreaReport | null> {
  const photo = photoOf(photoId);
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  return renderEngine.area(photoId, job);
}

/**
 * The selection of a photo as it is now, drawn as a mask over the picture
 * (opaque inside, soft edge and all): what a screen outlines with marching
 * ants. Null when nothing is selected or the area is empty.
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

/** Selects everything but the selection. */
export const invertSelection = (photoId: string) =>
  usePhotoStore.getState().edit(photoId, invertArea) !== undefined;

/** Selects nothing. */
export const deselect = (photoId: string) =>
  usePhotoStore.getState().edit(photoId, clearArea) !== undefined;

/** What using the selection needs: paper.js, the picture's size, the worker. */
function toolsFor(photo: Photo): AreaTools {
  return {
    combine: async (op, outlines) =>
      combinePaths(await loadPaper(), op, outlines),
    frame: layerFrame(photo),
    maskAsset: (job) => areaAsset(photo.id, job),
  };
}

/**
 * Makes the selection the mask of layers `ids` (manual layers, or layers by
 * group id), in place of theirs. The ids of the steps masked; null when
 * nothing is selected or none can hold a mask.
 */
export async function maskFromSelection(
  photoId: string,
  ids: string[],
): Promise<string[] | null> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = photoOf(photoId);
  const mask = photo ? await areaMaskFor(photo, toolsFor(photo)) : null;
  if (!mask) return null;
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => maskWithArea(now, { ids, mask }));
  if (!done && mask.kind === 'pixels') forgetAssets([mask.assetId]);
  return done ?? null;
}

/**
 * Fills the selection with `color` on a new layer on top: a vector path
 * when it is outlines, else a masked color fill. The new step's id; null
 * when nothing is selected.
 */
export async function fillSelection(
  photoId: string,
  color: string,
): Promise<string | null> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = photoOf(photoId);
  const fill = photo ? await areaFillFor(photo, toolsFor(photo)) : null;
  if (!fill) return null;
  const others = usePhotoStore.getState().order.filter((id) => id !== photoId);
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => fillArea(now, { color, mask: fill }, others));
  if (!done && fill.kind === 'pixels') forgetAssets([fill.assetId]);
  return done ?? null;
}

/** How using the selection with pixels went. */
export type AreaOutcome =
  | { done: true; stepId: string | null }
  /** Nothing selected, not Pixels, nothing inside, or the photo changed meanwhile. */
  | { done: false; reason: 'cannot' | 'empty' | 'changed' };

/**
 * Deletes the selection from a Pixels layer (Delete in Photoshop). With
 * nothing left, the layer's pixels go (`stepId` null).
 */
export async function deleteInSelection(
  photoId: string,
  stepId: string,
): Promise<AreaOutcome> {
  const photo = photoOf(photoId);
  const plan = photo ? erasePlan(photo, stepId) : null;
  if (!plan) return { done: false, reason: 'cannot' };
  await usePhotoStore.getState().computePhoto(photoId);
  const baked = await bakePixels(photoId, plan);
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => eraseInArea(now, { stepId, plan, baked }));
  if (done !== undefined) return { done: true, stepId: done };
  if (baked) forgetAssets([baked.assetId]);
  return { done: false, reason: 'changed' };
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
  const plan = photo ? copyPlan(photo, from) : null;
  if (!plan) return { done: false, reason: 'cannot' };
  await usePhotoStore.getState().computePhoto(photoId);
  const baked = await bakePixels(photoId, plan);
  if (!baked) return { done: false, reason: 'empty' };
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => copyArea(now, { from, baked }));
  if (done) return { done: true, stepId: done };
  forgetAssets([baked.assetId]);
  return { done: false, reason: 'changed' };
}

/**
 * Clips layers `ids` by `by` (⌥⌘G): they show only where it draws. `hide`
 * hides `by` so it only clips. The ids of the steps clipped; null when none.
 */
export const clipLayers = (
  photoId: string,
  ids: string[],
  by: string,
  hide = false,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => clipTo(photo, { ids, by, hide })) ?? null;

/** Releases layers `ids` from their clips, and what is clipped by them. */
export const releaseClips = (photoId: string, ids: string[]) =>
  usePhotoStore.getState().edit(photoId, (photo) => releaseClip(photo, ids)) ??
  null;
