import { timelineOf } from '@photo/doc';

import {
  layerFrame,
  momentPainter,
  usePhotoStore,
} from '../../../entities/photo';
import { paintNow } from '../model/player';

/**
 * For tests: how far the moment played is from the one that is saved, drawn
 * whole, as a share of 255 of each channel: over the picture, and at most.
 */
export async function momentApart(t: number) {
  const { photos, activeId } = usePhotoStore.getState();
  const photo = photos[activeId ?? ''];
  const found = photo && timelineOf(photo);
  const played = new OffscreenCanvas(1, 1);
  if (!found || !paintNow(played, t)) return null;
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
