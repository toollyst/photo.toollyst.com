import { timelineOf } from '@photo/doc';

import {
  layerFrame,
  momentPainter,
  usePhotoStore,
} from '../../../entities/photo';
import { isAllHere, paintNow, seekTimeline } from '../model/player';

/** For tests: the moment `t` as it is seen once it is gone to; null where there is none. */
async function seenMoment(t: number): Promise<OffscreenCanvas | null> {
  seekTimeline(t);
  const until = performance.now() + 10_000;
  while (!isAllHere()) {
    if (performance.now() > until) return null;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const canvas = new OffscreenCanvas(1, 1);
  return paintNow(canvas) ? canvas : null;
}

/** For tests: the colors at `points` (0–1) of the moment `t`, as it is seen. */
export async function momentColors(
  t: number,
  points: readonly (readonly [number, number])[],
) {
  const canvas = await seenMoment(t);
  const context = canvas?.getContext('2d', { willReadFrequently: true });
  if (!canvas || !context) return null;
  const { width, height } = canvas;
  const { data } = context.getImageData(0, 0, width, height);
  return points.map(([x, y]) => {
    const at = (Math.floor(y * height) * width + Math.floor(x * width)) * 4;
    return [...data.slice(at, at + 3)];
  });
}

/**
 * For tests: how far the moment played is from the one that is saved, drawn
 * whole, as a share of 255 of each channel: over the picture, and at most.
 */
export async function momentApart(t: number) {
  const { photos, activeId } = usePhotoStore.getState();
  const photo = photos[activeId ?? ''];
  const found = photo && timelineOf(photo);
  const played = found ? await seenMoment(t) : null;
  if (!found || !played) return null;
  const { width, height } = played;
  const saved = new OffscreenCanvas(width, height);
  const context = saved.getContext('2d');
  const own = played.getContext('2d');
  if (!context || !own) return null;
  const painter = momentPainter(photo.id, found.timeline, layerFrame(photo), {
    width,
    height,
  });
  await painter.paint(t, context);
  painter.close();
  const a = own.getImageData(0, 0, width, height).data;
  const b = context.getImageData(0, 0, width, height).data;
  let all = 0;
  let most = 0;
  for (let i = 0; i < a.length; i++) {
    const off = Math.abs(a[i] - b[i]);
    all += off;
    most = Math.max(most, off);
  }
  return { mean: all / ((a.length * 3) / 4), most };
}
