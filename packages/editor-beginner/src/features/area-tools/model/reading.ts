import { type PictureRead, PictureSays, type ReadThing } from '@photo/editor';
import { create } from 'zustand';

/*
 * What the photo says of itself to the tool in hand (`PictureSays`): one
 * reading at a time, begun by the tool's part on the stage and read there
 * and in its options both.
 */

type Reading = PictureRead & { photoId: string; thing: ReadThing };

export const useReading = create<{ now: Reading | null }>(() => ({
  now: null,
}));

let says: PictureSays | null = null;

/** What is read for the tool in hand on a photo; null when nothing is. */
export const saysOf = (photoId: string, thing: ReadThing) =>
  says?.photoId === photoId && says.thing === thing ? says : null;

/** Reads a photo for a tool until what it returns is called. */
export function startReading(photoId: string, thing: ReadThing): () => void {
  says?.close();
  const mine: PictureSays = new PictureSays(photoId, thing, () => {
    if (says === mine) {
      useReading.setState({ now: { photoId, thing, ...mine.now } });
    }
  });
  says = mine;
  useReading.setState({ now: { photoId, thing, ...mine.now } });
  return () => {
    mine.close();
    if (says !== mine) return;
    says = null;
    useReading.setState({ now: null });
  };
}

/** How the reading for a tool stands, while rendering; null when nothing is read. */
export const useReadingOf = (photoId: string, thing: ReadThing) =>
  useReading(({ now }) =>
    now?.photoId === photoId && now.thing === thing ? now : null,
  );
