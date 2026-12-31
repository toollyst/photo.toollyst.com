import { type Laid, laidPlacement, type Rect, type Size } from '@photo/engine';
import { boundsOf, type CanvasTurn, close } from './canvas-turn';

/*
 * Art on a face of something in the photo (a mockup), after the canvas
 * changes size or turns: the face goes with what it is of, and the art stays
 * where it lies on it, upright or not as it was. Pure.
 */

type XY = { x: number; y: number };

/**
 * `at`: where a place of the picture (0–1) went. What is on the art's layer
 * may have `turned` with it: then its box (`source`) is the one round it now
 * (`within`, pixels to pixels), lying turned back on the face as much.
 */
export function laidMoved(
  { laid, source }: { laid: Laid; source: Rect },
  at: (x: number, y: number) => XY,
  turned: CanvasTurn | undefined,
  {
    from,
    to,
    within,
  }: { from: Size; to: Size; within: Parameters<typeof boundsOf>[1] },
) {
  const places: XY[] = [];
  for (let i = 0; i < laid.face.length; i += 2)
    places.push(at(laid.face[i], laid.face[i + 1]));
  const { mirror, degrees } = turned ?? { mirror: false, degrees: 0 };
  // In a mirror, its left is its right.
  const [tl, tr, br, bl, ...round] = places;
  const face = [...(mirror ? [tr, tl, bl, br] : [tl, tr, br, bl]), ...round];
  const [wide, high] = [source.width * from.width, source.height * from.height];
  const bounds = boundsOf(
    {
      x: source.x * from.width,
      y: source.y * from.height,
      width: wide,
      height: high,
    },
    within,
  );
  const next: Rect = {
    x: close(bounds.x / to.width),
    y: close(bounds.y / to.height),
    width: close(bounds.width / to.width),
    height: close(bounds.height / to.height),
  };
  const quarters = degrees / 90;
  // Drawn wider or narrower than it is, it stays so, whichever side is its top.
  const drawn = laid.aspect / (wide / high);
  const lying = quarters % 2 !== 0 && Number.isInteger(quarters);
  const turn = (mirror ? -laid.turn : laid.turn) - degrees;
  const moved: Laid = {
    ...laid,
    face: face.flatMap(({ x, y }) => [x, y]),
    u: mirror ? 1 - laid.u : laid.u,
    turn: ((((turn + 180) % 360) + 360) % 360) - 180,
    size: ((laid.size / wide) * bounds.width) / (lying ? drawn : 1),
    aspect: (bounds.width / bounds.height) * (lying ? 1 / drawn : drawn),
  };
  return {
    laid: moved,
    source: next,
    placement: laidPlacement(moved, to),
  };
}
