import { usePhotoStore } from '@photo/editor';

/** The shot a hole is filled from until another is picked: the open photo beside this one in the strip; none when it is alone. */
export function nextShot(photoId: string): string[] {
  const { order, photos, tabs } = usePhotoStore.getState();
  const open = order.filter((id) => photos[id] && tabs.includes(id));
  const at = open.indexOf(photoId);
  const next = open[at + 1] ?? open[at - 1];
  return next && next !== photoId ? [next] : [];
}
