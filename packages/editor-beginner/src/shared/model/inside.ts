import { coverOf, insideOf, letGoInsides } from '@photo/editor';
import type { Area, Cover } from '@photo/engine';
import { create } from 'zustand';

/** Only what is selected is painted on, while something is: of every brush on the picture, for this visit. */
export const useOnlyInside = create<{ inside: boolean }>(() => ({
  inside: true,
}));

/** What a stroke is kept inside of now. */
export const insideNow = (area: Area | null | undefined): Area | null =>
  (useOnlyInside.getState().inside && area) || null;

/** What is selected, as strokes keep it (`insideOf`), and what it covers, for the screen: null when that is nothing. */
export type Inside = { area: Area; cover: Cover } | null;

const insides = new WeakMap<Area, { inside: Inside } | Promise<Inside>>();

/** What is selected as a brush is kept inside it: at once when it was drawn before. */
export function insideFor(
  photoId: string,
  selected: Area,
): { inside: Inside } | Promise<Inside> {
  const before = insides.get(selected);
  if (before) return before;
  const made = (async () => {
    const area = await insideOf(photoId, selected);
    const cover = area && (await coverOf(photoId, area));
    return area && cover ? { area, cover } : null;
  })();
  insides.set(selected, made);
  made.then(
    (inside) => insides.set(selected, { inside }),
    () => insides.delete(selected),
  );
  return made;
}

/** Whether any of a stroke, `size` % of the shorter side of a picture wide, is where something covers it. */
export function reaches(
  { points, size }: { points: readonly number[]; size: number },
  { canvas, box }: Cover,
  { width, height }: { width: number; height: number },
): boolean {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return true;
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const radius = ((size / 100) * Math.min(width, height)) / 2;
  // Across the cover's own pixels.
  const kx = canvas.width / box.width;
  const ky = canvas.height / box.height;
  const [rx, ry] = [(radius / width) * kx, (radius / height) * ky];
  const every = Math.max(1, Math.floor(Math.min(rx, ry) / 4));
  for (let i = 0; i + 1 < points.length; i += 2) {
    const [cx, cy] = [(points[i] - box.x) * kx, (points[i + 1] - box.y) * ky];
    const [right, bottom] = [
      Math.min(canvas.width - 1, cx + rx),
      Math.min(canvas.height - 1, cy + ry),
    ];
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= bottom; y += every) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x <= right; x += every) {
        const [dx, dy] = [(x + 0.5 - cx) / (rx + 1), (y + 0.5 - cy) / (ry + 1)];
        if (dx * dx + dy * dy > 1) continue;
        if (data[(y * canvas.width + x) * 4 + 3]) return true;
      }
    }
  }
  return false;
}

/** Draws what is selected before the first stroke that is kept inside it. */
export function watchSelection(photoId: string, area: Area | null) {
  if (!area) return;
  void Promise.resolve(insideOf(photoId, area)).catch(() => {});
  return () => letGoInsides(photoId);
}
