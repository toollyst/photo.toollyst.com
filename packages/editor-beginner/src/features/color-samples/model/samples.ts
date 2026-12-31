import {
  addSamples,
  moveSample,
  removeSamples,
  samplesOf,
  setSampleSize,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  translate,
  usePhotoStore,
} from '@photo/editor';
import { clipboard } from '@photo/editor/platform';
import type { MeanColor } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { useEffect, useMemo, useState } from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { watchCount } from '../../../shared/model/stage/counting';

const { getState } = usePhotoStore;

export const pinAt = (photoId: string, at: XY) =>
  getState().edit(photoId, (now) => addSamples(now, [at]));

export const putSample = (photoId: string, id: string, to: XY) =>
  getState().edit(photoId, (now) => moveSample(now, id, to));

export const dropSample = (photoId: string, id: string) =>
  getState().edit(photoId, (now) => removeSamples(now, [id]));

export const clearSamples = (photoId: string) =>
  getState().edit(photoId, (now) => removeSamples(now));

export const readAt = (photoId: string, size: number) =>
  getState().edit(photoId, (now) => setSampleSize(now, size));

/** The sample nearest a place, within `reach` pixels. */
export function sampleNear(
  photo: Pick<Photo, 'layout'>,
  at: XY,
  reach: number,
): string | null {
  let best: string | null = null;
  let far = reach;
  for (const { id, x, y } of samplesOf(photo).points) {
    const away = Math.hypot(x - at.x, y - at.y);
    if (away > far) continue;
    far = away;
    best = id;
  }
  return best;
}

export async function copyColor(said: string) {
  try {
    await clipboard().writeText(said);
    toast.add({ type: 'info', title: translate('Color copied') });
  } catch {
    toast.add({
      type: 'error',
      title: translate('The color couldn’t be copied'),
    });
  }
}

/** The samples' colors in the picture as it shows, by id, now and while a value is dragged; null where nothing shows. */
export function useSampleColors(
  photo: Pick<Photo, 'id' | 'steps' | 'layout'>,
): ReadonlyMap<string, MeanColor | null> {
  const { id: photoId } = photo;
  const samples = samplesOf(photo);
  const frame = layerFrame(photo as Photo);
  const step = photo.steps.at(-1)?.id ?? 'source';
  const [read, setRead] = useState<{
    of: string;
    colors: ReadonlyMap<string, MeanColor | null>;
  }>({ of: photoId, colors: new Map() });
  const asked = useMemo(
    () =>
      samples.points.length
        ? {
            name: JSON.stringify([samples, frame.width]),
            bare: true,
            colors: {
              at: samples.points.map(({ x, y }) => ({
                x: x / frame.width,
                y: y / frame.height,
              })),
              size: samples.size,
              frame: frame.width,
            },
          }
        : null,
    [samples, frame.width, frame.height],
  );
  useEffect(() => {
    if (!asked) return;
    const watch = watchCount(photoId, step, asked, ({ colors }) => {
      if (!colors) return;
      setRead({
        of: photoId,
        colors: new Map(
          samples.points.map(({ id }, i) => [id, colors[i] ?? null]),
        ),
      });
    });
    return () => watch.stop();
  }, [photoId, step, asked, samples]);
  return read.of === photoId ? read.colors : NONE;
}
const NONE: ReadonlyMap<string, MeanColor | null> = new Map();
