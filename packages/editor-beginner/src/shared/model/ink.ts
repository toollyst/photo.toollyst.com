import {
  inputAt,
  stepIsOf,
  usePhotoStore,
  useShownPixels,
} from '@photo/editor';
import { create } from 'zustand';

/** A line as a hand drew it, looking as what it becomes does. */
export type Ink = {
  /** An SVG path in the photo's pixels. */
  d: string;
  /** The person's own colors, not the app's. */
  fill?: string;
  stroke?: string;
  /** How thick the line is, in the photo's pixels. */
  width?: number;
  /** What is under it shows through: it is drawn under lines that are there. */
  under?: true;
  /** See-through: it takes away what is under it. */
  takes?: true;
};

type Left = { id: number; photoId: string; ink: Ink };

/** What was drawn on the photo and it isn't drawn with yet: it stands over it till then, so nothing blinks. */
export const useInk = create<{ left: readonly Left[] }>(() => ({ left: [] }));

/** Let go of by then (ms), whatever the stage shows, once the photo is done being drawn. */
const LONGEST = 5000;

/** Whether the stage shows the photo as it is now, whole: at its size or a smaller copy. */
function isShown(photoId: string): boolean {
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  const last = photo?.steps.at(-1)?.id;
  if (!last) return true;
  const { key, version } = inputAt(photo, results[photoId], photo.steps.length);
  return (
    key === last &&
    useShownPixels.getState()[photoId]?.version === version &&
    stepIsOf(photoId, photo, last)
  );
}
let last = 0;

/**
 * Leaves what the hand let go of where it was. `gone`: nothing came of it.
 * `made`: the edit is made, and it goes once the stage shows the photo drawn
 * with it, or it is undone first.
 */
export function leaveInk(photoId: string, ink: Ink) {
  const id = ++last;
  useInk.setState(({ left }) => ({ left: [...left, { id, photoId, ink }] }));
  const gone = () =>
    useInk.setState(({ left }) => ({
      left: left.filter((each) => each.id !== id),
    }));
  const made = () => {
    const depth = () =>
      usePhotoStore.getState().undoStack[photoId]?.length ?? 0;
    const at = depth();
    const over = () => {
      clearTimeout(timer);
      stopPicture();
      stopPhoto();
      gone();
    };
    const late = () => {
      if (usePhotoStore.getState().computing[photoId]) {
        timer = setTimeout(late, LONGEST);
      } else over();
    };
    let timer = setTimeout(late, LONGEST);
    const stopPicture = useShownPixels.subscribe(() => {
      if (isShown(photoId)) over();
    });
    const stopPhoto = usePhotoStore.subscribe(() => {
      if (depth() < at) over();
    });
    if (isShown(photoId)) over();
  };
  return { gone, made };
}
