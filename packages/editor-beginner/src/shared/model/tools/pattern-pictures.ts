import {
  aloneJobs,
  type PhotoDocument,
  patternSurround,
  patternsMade,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureWithSoon,
  usePhotoStore,
} from '@photo/editor';
import { type StepJob, sameData } from '@photo/engine';
import { useEffect } from 'react';
import { create } from 'zustand';

import { patternBounds } from './pattern-edit';

/** One repeat of a pattern, by its layer, and what it was drawn of. */
type Drawn = { url: string | null; of: readonly StepJob[] };

const usePictures = create<Readonly<Record<string, Drawn>>>(() => ({}));

/** Its longest side: a tile's own at twice the screen's pixels. */
const SIDE = 96;
const SOON_MS = 60;

/** One repeat of a pattern made in a photo, `side` pixels on its longer side, and its shape there; null when there is none any more. */
export async function patternRepeat(
  photoId: string,
  id: string,
  side: number,
  going: () => boolean,
): Promise<OffscreenCanvas | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  const bounds = photo && (await patternBounds(photo, id));
  if (!bounds) return null;
  const frame = layerFrame(photo);
  const picture = await pictureWithSoon(
    photoId,
    (now): Pick<PhotoDocument, 'steps' | 'groups'> =>
      patternSurround(now, id, { bounds, frame }),
    going,
    { keptOnly: true },
  );
  if (!picture) return null;
  const at = picture.width / frame.width;
  const [width, height] = [bounds.width * at, bounds.height * at];
  const k = side / Math.max(width, height);
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(width * k)),
    Math.max(1, Math.round(height * k)),
  );
  const context = canvas.getContext('2d');
  if (context) context.imageSmoothingQuality = 'high';
  context?.drawImage(
    picture,
    bounds.x * at,
    bounds.y * at,
    width,
    height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  picture.close();
  return canvas;
}

async function draw(photoId: string, id: string, going: () => boolean) {
  const canvas = await patternRepeat(photoId, id, SIDE, going);
  return canvas && URL.createObjectURL(await canvas.convertToBlob());
}

/** The patterns made in a photo, each with its picture once it is drawn; drawn again as it changes. */
export function usePatternPictures(
  photo: Photo,
): { id: string; name: string; url: string | null }[] {
  const made = patternsMade(photo);
  const drawn = usePictures();
  const { id: photoId, steps, groups } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what the photo's layers are, nothing else of it
  useEffect(() => {
    let going = true;
    const drawAll = async () => {
      for (const { id } of made) {
        const of = aloneJobs({ steps, groups }, id);
        const last = usePictures.getState()[id];
        if (last && sameData(last.of, of)) continue;
        const url = await draw(photoId, id, () => going).catch(() => null);
        if (!going) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (last?.url) URL.revokeObjectURL(last.url);
        usePictures.setState({ [id]: { url, of } });
      }
    };
    // Not for each step of a drag.
    const soon = setTimeout(drawAll, SOON_MS);
    return () => {
      clearTimeout(soon);
      going = false;
    };
  }, [photoId, steps, groups]);
  return made.map(({ id, name }) => ({
    id,
    name,
    url: drawn[id]?.url ?? null,
  }));
}
