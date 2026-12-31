import {
  aloneJobs,
  areaJob,
  groupSteps,
  groupWithin,
  inGroup,
  moveIntoBoard,
  type PhotoDocument,
  showPattern,
} from '@photo/doc';
import {
  layerFrame,
  msg,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '@photo/editor';
import { getLayerSpec, layerKindOf, type Rect, vectorArt } from '@photo/engine';
import { useLayoutEffect } from 'react';
import { create } from 'zustand';

import { say } from '../../lib/say';

/*
 * A pattern changed while it repeats: its own layer, hidden else, is shown
 * where it lies, and all round it the pattern goes on. It is worked on with
 * the tools any layer is; what is drawn meanwhile is part of it. It ends
 * with Done or Escape, or when something else is selected. Undone past its
 * end, it goes on.
 */

type Editing = {
  /** The pattern's layer. */
  swatch: string;
  /** The layer it was opened from: it repeats as that one's fill does. */
  from: string | null;
  on: boolean;
  /** Where a new one is found was said. */
  said?: boolean;
};

type State = ReturnType<typeof usePhotoStore.getState>;

const usePatternEdit = create<Readonly<Record<string, Editing>>>(() => ({}));

/** What of a photo is changed as a pattern; null: none. */
export const useEditedPattern = (photoId: string): Editing | null =>
  usePatternEdit((s) => (s[photoId]?.on ? s[photoId] : null));

const switched = (photoId: string, on: boolean) => {
  const now = usePatternEdit.getState()[photoId];
  if (now && now.on !== on) {
    usePatternEdit.setState({ [photoId]: { ...now, on } });
  }
};

/** Begins with one: shown, selected, and repeated as `from` is filled with it. `made`: it was made by the last press, and undone with it. */
export function editPattern(
  photoId: string,
  swatch: string,
  from: string | null = null,
  { made = false }: { made?: boolean } = {},
) {
  const store = usePhotoStore.getState();
  if (!store.photos[photoId]?.groups[swatch]) return;
  usePatternEdit.setState({ [photoId]: { swatch, from, on: true } });
  store[made ? 'keep' : 'edit'](photoId, (photo) =>
    showPattern(photo, swatch, true, { kind: 'group', groupId: swatch }),
  );
}

const inSwatch = (photo: Photo, swatch: string) => {
  const own = new Set(groupSteps(photo, swatch).map(({ id }) => id));
  const { selection } = photo;
  return selection.kind === 'step'
    ? own.has(selection.stepId)
    : selection.kind === 'group'
      ? selection.groupId === swatch ||
        groupWithin(photo, selection.groupId, swatch)
      : // Pressed beside the photo: nothing is selected, and it goes on.
        selection.kind === 'output';
};

/** Ends it: its layer is hidden again, and the one it was opened from selected, unless something else is. */
export function endPattern(photoId: string) {
  const own = usePatternEdit.getState()[photoId];
  if (!own?.on) return;
  switched(photoId, false);
  if (own.from === null && !own.said) {
    usePatternEdit.setState({ [photoId]: { ...own, on: false, said: true } });
    say(
      msg('The pattern is kept'),
      msg('It is with the patterns any shape can be filled with.'),
    );
  }
  usePhotoStore.getState().edit(photoId, (photo) => {
    const back = photo.steps.find(({ id }) => id === own.from);
    return showPattern(
      photo,
      own.swatch,
      false,
      !inSwatch(photo, own.swatch)
        ? photo.selection
        : back
          ? { kind: 'step', stepId: back.id }
          : { kind: 'source' },
    );
  });
}

/** Whether the photo came to what it is by an undo or a redo: an edit writes its history as it changes the photo. */
const wentBack = (state: State, before: State) =>
  state.undoStack === before.undoStack;

const isContent = ({ toolId }: PhotoDocument['steps'][number]) =>
  !!getLayerSpec(layerKindOf(toolId) ?? '')?.content;

/** What came on the photo beside the pattern: part of it, by the edit that drew it. */
function takeIn(photo: Photo, was: Photo, swatch: string) {
  const had = new Set(was.steps.map(({ id }) => id));
  const came = photo.steps.filter(
    (step) =>
      !had.has(step.id) && isContent(step) && !inGroup(photo, step, swatch),
  );
  for (const { id } of came) {
    usePhotoStore
      .getState()
      .keep(photo.id, (now) => moveIntoBoard(now, id, swatch));
  }
  return came.length > 0;
}

function changed(photoId: string, state: State, before: State) {
  const own = usePatternEdit.getState()[photoId];
  const photo = state.photos[photoId];
  const was = before.photos[photoId];
  if (!own || !photo || !was || photo === was) return;
  const { swatch } = own;
  const isShown = ({ groups }: Photo) => groups[swatch]?.enabled === true;
  const shown = isShown(photo);
  const back = wentBack(state, before);
  if (!own.on) {
    if (shown && back && !isShown(was)) switched(photoId, true);
    return;
  }
  // Undone to before it, taken away, or hidden by hand.
  if (!shown) return switched(photoId, false);
  if (!back && takeIn(photo, was, swatch)) return;
  if (!inSwatch(photo, swatch)) endPattern(photoId);
}

/** For a photo's stage: what is edited as a pattern follows its undo, its selection and what is drawn. */
export function useWatchedPattern(photoId: string) {
  useLayoutEffect(
    () =>
      usePhotoStore.subscribe((state, before) =>
        changed(photoId, state, before),
      ),
    [photoId],
  );
}

/** Where a pattern of shapes and paths draws, in the photo's pixels; null when it is made of anything else. */
export const outlineBounds = (photo: Photo, swatch: string): Rect | null =>
  vectorArt(aloneJobs(photo, swatch), layerFrame(photo))?.bounds ?? null;

/** Where any pattern's artwork draws: its outlines, or all that isn't clear. Null: nothing. */
export async function patternBounds(
  photo: Photo,
  swatch: string,
): Promise<Rect | null> {
  const frame = layerFrame(photo);
  const drawn = outlineBounds(photo, swatch);
  if (drawn) return drawn;
  const job = areaJob(photo, {
    parts: [{ op: 'add', shape: { kind: 'layer', id: swatch } }],
    feather: 0,
    invert: false,
  });
  const box = job && (await photoPorts(photo.id).areaBounds(job));
  return (
    box && {
      x: box.x * frame.width,
      y: box.y * frame.height,
      width: box.width * frame.width,
      height: box.height * frame.height,
    }
  );
}

/** How a pattern repeats where it is used: as `from` is filled with it, else as the first that is. */
export function laidAs(
  photo: Photo,
  swatch: string,
  from: string | null,
): Readonly<Record<string, unknown>> {
  const uses = photo.steps.filter(
    ({ values }) =>
      values.fillStyle === 'pattern' &&
      values.fillPattern === 'art' &&
      values.fillPatternArt === swatch,
  );
  return (uses.find(({ id }) => id === from) ?? uses[0])?.values ?? {};
}
