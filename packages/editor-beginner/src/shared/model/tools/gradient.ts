import {
  type GradientColor,
  type GradientIn,
  gradientBetween,
  gradientColors,
  setGradientColors,
  withGradientColor,
  withoutGradientColor,
} from '@photo/doc';
import { usePhotoStore } from '@photo/editor';
import { colorAt, gradientStops } from '@photo/engine';
import { create } from 'zustand';

/** The color of a gradient picked, to be changed by its bar or on the photo; never saved. */
const usePicked = create<{ of: string | null; index: number }>(() => ({
  of: null,
  index: 0,
}));

const nameOf = ({ stepId, of }: GradientIn) => `${stepId}:${of}`;

export const pickGradientColor = (where: GradientIn, index: number) =>
  usePicked.setState({ of: nameOf(where), index });

/** Which of a gradient's `count` colors is picked: its first until one is. */
export function usePickedColor(where: GradientIn, count: number): number {
  const { of, index } = usePicked();
  return of === nameOf(where) && index < count ? index : 0;
}

export function pickedColor(where: GradientIn): number {
  const { of, index } = usePicked.getState();
  return of === nameOf(where) ? index : 0;
}

/** Puts a gradient's colors, one undo while the same drag goes on. */
export function putColors(
  photoId: string,
  where: GradientIn,
  colors: readonly GradientColor[],
) {
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => setGradientColors(photo, where, colors));
}

const colorsNow = (photoId: string, where: GradientIn) => {
  const photo = usePhotoStore.getState().photos[photoId];
  return (photo && gradientColors(photo, where)) ?? [];
};

/** One of them elsewhere along it, or another color; its ends stay ends. */
export function changeColor(
  photoId: string,
  where: GradientIn,
  index: number,
  change: Partial<GradientColor>,
) {
  putColors(
    photoId,
    where,
    colorsNow(photoId, where).map((each, i) =>
      i === index
        ? {
            ...each,
            ...change,
            // Changed by hand it follows no swatch.
            ...(change.color ? { swatch: null } : {}),
          }
        : each,
    ),
  );
}

/** One more at a place, in the color there now, picked; which it is. */
export function addColorAt(
  photoId: string,
  where: GradientIn,
  at: number,
): number {
  const now = colorsNow(photoId, where);
  const photo = usePhotoStore.getState().photos[photoId];
  const there = colorAt(
    gradientStops(
      now[0].color,
      now.slice(1, -1).map(({ at, color }) => ({ at, color })),
      now[now.length - 1].color,
      photo && gradientBetween(photo, where),
    ),
    at / 100,
  );
  const { colors, index } = withGradientColor(
    now,
    at,
    there && there !== 'transparent' ? there : '#ffffff',
  );
  putColors(photoId, where, colors);
  pickGradientColor(where, index);
  return index;
}

/** One more where there is most room for it. */
export function addColor(photoId: string, where: GradientIn) {
  const places = colorsNow(photoId, where)
    .map(({ at }) => at)
    .sort((a, b) => a - b);
  let at = 50;
  let most = 0;
  for (let i = 1; i < places.length; i++) {
    const gap = places[i] - places[i - 1];
    if (gap <= most) continue;
    most = gap;
    at = places[i - 1] + gap / 2;
  }
  addColorAt(photoId, where, at);
}

export function takeColorAway(
  photoId: string,
  where: GradientIn,
  index: number,
) {
  const now = colorsNow(photoId, where);
  if (now.length < 3) return;
  putColors(photoId, where, withoutGradientColor(now, index));
  pickGradientColor(where, Math.min(index, now.length - 2));
}
