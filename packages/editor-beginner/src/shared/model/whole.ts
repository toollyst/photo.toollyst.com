import type { PhotoDocument } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureWithSoon,
  stepMade,
  usePhotoStore,
} from '@photo/editor';
import { renderEngine, type Size } from '@photo/engine';
import { create } from 'zustand';

/*
 * The whole photo while a frame is put on it: drawn once when its tool is
 * taken, kept nowhere, and none of it an edit (`wholePhoto`). What was
 * framed stands on the stage until the photo itself shows it.
 */

type Shown = { photoId: string; picture: ImageBitmap };

type Wholes = {
  /** The whole photo, while its frame is set. */
  whole: Shown | null;
  /**
   * What was framed, in place of the photo until that is drawn: these four
   * places of the picture (0–1, clockwise from the top left) are the
   * corners of a photo of this size.
   */
  left: (Shown & { quad: readonly number[]; size: Size }) | null;
};

export const useWholes = create<Wholes>(() => ({ whole: null, left: null }));

/** The long side of the picture taken of the photo as it is. */
const COPY_SIDE = 2048;
/** Frames the stage takes to show a picture that was just made. */
const SHOWN_IN = 3;

/** Draws a photo's whole, `document`, until it is there or it is called off. */
export function drawWhole(
  photoId: string,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
): () => void {
  let going = true;
  void pictureWithSoon(
    photoId,
    () => document,
    () => going,
  ).then((picture) => {
    if (!picture) return;
    useWholes.getState().whole?.picture.close();
    useWholes.setState({ whole: { photoId, picture } });
  });
  return () => {
    going = false;
  };
}

/** Nothing is framed any more. */
export function forgetWhole() {
  useWholes.getState().whole?.picture.close();
  useWholes.setState({ whole: null });
}

/** The photo as the stage shows it, no larger than the stage needs. */
const shownNow = ({ id, steps }: Photo) =>
  renderEngine.frame(id, steps.at(-1)?.id ?? 'source', {
    maxSide: COPY_SIDE,
    preview: true,
  });

/**
 * Makes an edit that crops the photo to `quad` (0–1 of what was framed):
 * what is in it stands on the stage at once, and until the photo is drawn
 * that way, so nothing of before is seen in between. False when the edit
 * did nothing.
 */
export function cropTo(
  photoId: string,
  quad: readonly number[],
  edit: () => unknown,
): boolean {
  const { whole } = useWholes.getState();
  const before = usePhotoStore.getState().photos[photoId];
  if (!before) return false;
  const picture = whole?.photoId === photoId ? whole.picture : shownNow(before);
  // Asked for before the edit: it is the picture there was.
  if (!edit()) {
    if (picture instanceof Promise) {
      picture.then(
        (each) => each.close(),
        () => {},
      );
    }
    return false;
  }
  const leave = async (from: ImageBitmap) => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) return from.close();
    const left = { photoId, picture: from, quad, size: layerFrame(photo) };
    useWholes.getState().left?.picture.close();
    useWholes.setState((state) => ({
      left,
      whole: state.whole?.picture === from ? null : state.whole,
    }));
    await stepMade(photoId, photo.steps.at(-1)?.id ?? 'source');
    for (let i = 0; i < SHOWN_IN; i++) {
      await new Promise((next) => requestAnimationFrame(next));
    }
    if (useWholes.getState().left !== left) return;
    useWholes.setState({ left: null });
    from.close();
  };
  if (picture instanceof Promise) picture.then(leave, () => {});
  else void leave(picture);
  return true;
}
