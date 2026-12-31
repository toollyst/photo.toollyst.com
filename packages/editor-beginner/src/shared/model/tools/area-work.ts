import {
  type AreaAim,
  type AreaUses,
  type EraseBy,
  holdsPhotos,
  selectedThing,
} from '@photo/doc';
import {
  type AimedAt,
  type Erased,
  eraseSelected,
  heldTool,
  layOnSelected,
  msg,
  type Photo,
  putDown,
  removeBackground,
  sendSelection,
  stopFinding,
  toolOf,
  translate,
  useAreaUses,
  useFinding,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import type { FormValues } from '@photo/engine';
import { create } from 'zustand';

import { showColumnForLayer, showWorks } from '../column';
import { isBlankBottom, useBlankBottom } from '../stage/counted-picture';
import { isAboutArea, lookAt } from '../stage/looking';

/*
 * What is done with what is selected of the photo, for the buttons and the
 * keys alike: what it is aimed at (told by itself, or as the person chose),
 * what fills what is erased, and what was done, said once to those who
 * don't see it.
 */

/** What the person aimed at, and the layer that was selected then. */
type Aimed = { aim: Exclude<AreaAim, 'auto'>; layer: string | null };

const useAimed = create<Readonly<Record<string, Aimed | undefined>>>(
  () => ({}),
);

const layerOf = (photo: Photo) => selectedThing(photo)?.id ?? null;

// Until another layer is selected, or it is gone: then it is told again.
usePhotoStore.subscribe(({ photos }, before) => {
  if (photos === before.photos) return;
  for (const [id, aimed] of Object.entries(useAimed.getState())) {
    if (!aimed) continue;
    const photo = photos[id];
    if (
      !photo ||
      (photo !== before.photos[id] && layerOf(photo) !== aimed.layer)
    ) {
      useAimed.setState({ [id]: undefined });
    }
  }
  for (const id of Object.keys(useFilled.getState())) {
    if (!photos[id]) useFilled.setState({ [id]: undefined });
  }
});

/** What fills what is erased of a photo, once the person said, for as long as it is open. */
const useFilled = create<Readonly<Record<string, EraseBy | undefined>>>(
  () => ({}),
);

export const useFillBy = (photoId: string): EraseBy =>
  useFilled((s) => s[photoId]) ?? 'model';

/** The same for a press. */
export const fillByNow = (photoId: string): EraseBy =>
  useFilled.getState()[photoId] ?? 'model';

export const setFillBy = (photoId: string, by: EraseBy) =>
  useFilled.setState({ [photoId]: by });

export const useAim = (photoId: string): AreaAim =>
  useAimed((s) => s[photoId]?.aim) ?? 'auto';

export function setAim(photo: Photo, aim: AreaAim) {
  useAimed.setState({
    [photo.id]: aim === 'auto' ? undefined : { aim, layer: layerOf(photo) },
  });
}

/** What each use is on, as a photo's selection stands; null while that is drawn. */
export function useUses(photo: Photo): AreaUses | null {
  const aim = useAim(photo.id);
  const blank =
    useBlankBottom(photo.id, holdsPhotos(photo), !!photo.area) === true;
  return useAreaUses(photo, { aim, blank });
}

/** The same for a press. */
export async function aimedAt(photo: Photo): Promise<AimedAt> {
  const aim = useAimed.getState()[photo.id]?.aim ?? 'auto';
  return { aim, blank: await isBlankBottom(photo).catch(() => false) };
}

// The model it takes is asked for beside the photo, under the buttons.
useFinding.subscribe(({ now }, { now: before }) => {
  if (now?.thing !== 'erase' || now.stage !== 'models') return;
  if (before?.stage !== 'models') showWorks(now.photoId);
});

/** What was done last, for those who don't see the photo; `count`: how often, so the same is said again. */
export const useDone = create<{ words: string; count: number }>(() => ({
  words: '',
  count: 0,
}));

/** Says what was done. */
export const sayDone = (words: string) =>
  useDone.setState(({ count }) => ({ words, count: count + 1 }));

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

const ERASED: Record<Erased, string> = {
  filled: msg('What was selected is erased, and filled from around it.'),
  hidden: msg('What was selected of the layer is hidden.'),
};

/** Erases what is selected, `by` saying what fills it: from then on for this photo. */
export async function pressErase(photoId: string, by?: EraseBy) {
  const photo = photoOf(photoId);
  if (!photo?.area) return;
  if (by) {
    setFillBy(photoId, by);
    // It waited for the model.
    stopFinding();
  }
  const fill = fillByNow(photoId);
  const erased = await eraseSelected(photoId, await aimedAt(photo), fill);
  if (erased) sayDone(translate(ERASED[erased]));
}

/** Only what is selected is kept, of the photo or of a layer. */
export async function pressBackground(photoId: string) {
  const photo = photoOf(photoId);
  if (!photo?.area) return;
  if (await removeBackground(photoId, await aimedAt(photo))) {
    sayDone(translate('All but what is selected is hidden.'));
  }
}

/** Lays a layer that changes only what is selected; whether it is there. */
export async function layHere(
  photoId: string,
  choice: { toolId: string; values?: FormValues; label?: string },
): Promise<boolean> {
  const photo = photoOf(photoId);
  if (!photo?.area) return false;
  return layOnSelected(photoId, await aimedAt(photo), choice);
}

/** The light and color of what is selected alone; whether the layer is there. */
export async function pressAdjust(photoId: string): Promise<boolean> {
  const made = await layHere(photoId, { toolId: 'layer:adjust' });
  if (made)
    sayDone(translate('Added a layer that changes only what is selected.'));
  return made;
}

/** What is selected on a layer of its own (⌘J). */
export const pressCopy = (photoId: string) => sendSelection(photoId, 'layer');

/** The layer just made of it (or masked by it) is what comes next: its values, no tool in hand. */
export function showMade(photoId: string) {
  putDown(photoId);
  usePicked.getState().clear();
  lookAt(photoId, { kind: 'step' });
  showColumnForLayer();
}

/**
 * Whether what is selected of a photo is what is worked on: the column is
 * about it with no tool in its place, or a tool that selects is in hand.
 */
export function isOnArea(photoId: string): boolean {
  if (!photoOf(photoId)?.area) return false;
  const tool = toolOf(heldTool(photoId));
  if (tool?.kind !== 'held' || !tool.Options) return isAboutArea(photoId);
  return tool.group === 'area' && !tool.onArea;
}
