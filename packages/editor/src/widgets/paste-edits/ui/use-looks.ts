import type { DevelopPresetEntry } from '@photo/doc';
import { useEffect, useState } from 'react';

import type { Edits } from '../model/edits';
import { type Look, PasteLooks } from '../model/looks';
import type { PasteHow } from '../model/made';

const NO_LOOKS: ReadonlyMap<string, Look> = new Map();
const NO_PICTURES: ReadonlyMap<string, ImageBitmap> = new Map();

/** The pictures of `ids` with the edits on them, and of every preset on the first. */
export function useLooks(
  ids: readonly string[],
  box: { width: number; height: number },
  edits: Edits | null,
  how: PasteHow | null,
  presets: readonly DevelopPresetEntry[] | null,
) {
  const [looks, setLooks] = useState(NO_LOOKS);
  const [pictures, setPictures] = useState(NO_PICTURES);
  const [drawing, setDrawing] = useState<PasteLooks | null>(null);

  useEffect(() => {
    const made = new PasteLooks(ids, box, {
      photo: (id, look) => setLooks((now) => new Map(now).set(id, look)),
      preset: (name, picture) =>
        setPictures((now) => new Map(now).set(name, picture)),
    });
    setDrawing(made);
    return () => {
      made.close();
      setLooks(NO_LOOKS);
      setPictures(NO_PICTURES);
    };
  }, [ids, box]);

  useEffect(() => {
    if (drawing && edits && how) drawing.ask(edits, how);
  }, [drawing, edits, how]);

  useEffect(() => {
    if (drawing && presets) drawing.askPresets(presets);
  }, [drawing, presets]);

  return { looks, pictures };
}
