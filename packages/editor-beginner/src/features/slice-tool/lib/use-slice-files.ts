import {
  type LayerBox,
  type SliceFile,
  sliceFilesOf,
  slicesOf,
} from '@photo/doc';
import { assetPicture, type Photo, sliceBoxes } from '@photo/editor';
import type { Rect } from '@photo/engine';
import { useEffect, useMemo, useState } from 'react';

/** How long a photo rests before what its layers draw is looked at again, in ms. */
const REST_MS = 250;

const NOTHING: ReadonlyMap<string, LayerBox> = new Map();

export type SliceShown = {
  /** Every file the slices save as. */
  files: SliceFile[];
  /** Where each is on the photo at 1x; one whose layer draws nothing has none. */
  boxes: ReadonlyMap<string, Rect>;
};

/** The files a photo's slices save as, and where each is: a box as it is dragged, a layer's once the photo rests. */
export function useSliceFiles(photo: Photo): SliceShown {
  const [drawn, setDrawn] = useState(NOTHING);
  const hasLayers = slicesOf(photo).some(({ of }) => of);
  useEffect(() => {
    if (!hasLayers) return;
    let live = true;
    const timer = setTimeout(() => {
      sliceBoxes(photo).then(
        (found) => live && setDrawn(found),
        // Gone meanwhile, or a layer that can't be drawn: as it was.
        () => {},
      );
    }, REST_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [photo, hasLayers]);
  return useMemo(() => {
    const boxes = new Map<string, Rect>();
    for (const { id, box, of, room, alone } of slicesOf(photo)) {
      const at = box ?? drawn.get(of ?? '');
      if (!at) continue;
      const size = (alone && room) || at;
      boxes.set(id, {
        x: at.x + (at.width - size.width) / 2,
        y: at.y + (at.height - size.height) / 2,
        width: size.width,
        height: size.height,
      });
    }
    return { files: sliceFilesOf(photo, drawn), boxes };
  }, [photo, drawn]);
}

/**
 * A picture as its own address. It is small, and one of a blob's could be
 * let go of before the picture it was given to had read it.
 */
const dataUrlOf = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** An asset's own picture, small; null until it is there, and when it draws nothing. */
export function useAssetPicture(photo: Photo, id: string, side: number) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      assetPicture(photo, id, side).then(
        async (blob) => {
          const made = blob && (await dataUrlOf(blob));
          if (live) setUrl(made);
        },
        () => {},
      );
    }, REST_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [photo, id, side]);
  return url;
}
