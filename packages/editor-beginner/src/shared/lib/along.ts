import type { XY } from './stage/drag-on-stage';

/**
 * Goes along a hand's way as it grows and tells the regions it has been
 * through, each once, the first the first. `step`: how close together it
 * asks, in the photo's pixels.
 */
export function along(
  hits: { at: (place: XY, last?: number) => number },
  step: number,
) {
  const found: number[] = [];
  let last: XY | null = null;
  let on = -1;
  const ask = (place: XY) => {
    on = hits.at(place, on);
    if (on >= 0 && !found.includes(on)) found.push(on);
  };
  return (places: readonly XY[]) => {
    for (const place of places) {
      if (last) {
        const far = Math.hypot(place.x - last.x, place.y - last.y);
        const count = Math.floor(far / step);
        for (let i = 1; i < count; i++) {
          const t = i / count;
          ask({
            x: last.x + (place.x - last.x) * t,
            y: last.y + (place.y - last.y) * t,
          });
        }
      }
      ask(place);
      last = place;
    }
    return found;
  };
}
