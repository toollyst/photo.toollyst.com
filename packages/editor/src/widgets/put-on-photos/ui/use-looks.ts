import { useEffect, useState } from 'react';

import { type Look, PasteLooks, type Small } from '../model/looks';
import type { Making } from '../model/making';

/** As large as a photo is drawn. */
const BOX = { width: 720, height: 720 };

const NO_LOOKS: ReadonlyMap<string, Look> = new Map();
const NO_PICTURES: ReadonlyMap<string, ImageBitmap> = new Map();

/** The pictures of `ids` with what is made on them, and of everything `small` on the first. */
export function useLooks(
  ids: readonly string[],
  making: Making | null,
  small: readonly Small[] | null,
) {
  const [looks, setLooks] = useState(NO_LOOKS);
  const [pictures, setPictures] = useState(NO_PICTURES);
  const [drawing, setDrawing] = useState<PasteLooks | null>(null);

  useEffect(() => {
    const made = new PasteLooks(ids, BOX, {
      photo: (id, look) => setLooks((now) => new Map(now).set(id, look)),
      small: (id, picture) =>
        setPictures((now) => new Map(now).set(id, picture)),
    });
    setDrawing(made);
    return () => {
      made.close();
      setLooks(NO_LOOKS);
      setPictures(NO_PICTURES);
    };
  }, [ids]);

  useEffect(() => {
    if (drawing && making) drawing.ask(making);
  }, [drawing, making]);

  useEffect(() => {
    if (drawing && small) drawing.askSmall(small);
  }, [drawing, small]);

  return { looks, pictures };
}
