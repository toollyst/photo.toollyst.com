/*
 * A view turned or mirrored on its stage. The picture and all that is over
 * it are one box, turned whole by CSS, so what is drawn there is drawn as it
 * always was. Only where a hand is has to be told apart: on the page a
 * turned box is the rectangle round it. `boxOn` and `flatAt` say both as
 * they would be with nothing turned, so a tool works them out as ever.
 */

export type ViewTurn = {
  /** Clockwise, in degrees: over −180, to 180. */
  turn: number;
  /** Mirrored left to right, before it is turned. */
  flipped: boolean;
};

type Point = { x: number; y: number };
type Box = { left: number; top: number; width: number; height: number };

export const UPRIGHT: ViewTurn = { turn: 0, flipped: false };

export const isTurned = ({ turn, flipped }: ViewTurn) => turn !== 0 || flipped;

/** An angle as it is said: over −180, to 180, to a tenth. */
export function saidTurn(degrees: number): number {
  const round = ((degrees % 360) + 360) % 360;
  const near = Math.round(round * 10) / 10;
  return near > 180 ? near - 360 : near;
}

/** Sine and cosine, whole for the quarter turns: a pixel stays a pixel. */
function sides(turn: number): [sin: number, cos: number] {
  const quarter = turn / 90;
  if (Number.isInteger(quarter)) {
    const at = ((quarter % 4) + 4) % 4;
    return [[0, 1, 0, -1][at] ?? 0, [1, 0, -1, 0][at] ?? 1];
  }
  const angle = (turn * Math.PI) / 180;
  return [Math.sin(angle), Math.cos(angle)];
}

/** A way across the screen as one across the picture. */
export function flatWay({ x, y }: Point, { turn, flipped }: ViewTurn): Point {
  const [sin, cos] = sides(turn);
  const along = x * cos + y * sin;
  return { x: flipped ? -along : along, y: y * cos - x * sin };
}

/** A way across the picture as it is seen. */
export function seenWay({ x, y }: Point, { turn, flipped }: ViewTurn): Point {
  const [sin, cos] = sides(turn);
  const across = flipped ? -x : x;
  return { x: across * cos - y * sin, y: across * sin + y * cos };
}

/** A point of the screen where it would be with nothing turned round `center`. */
export function flatPoint(at: Point, center: Point, view: ViewTurn): Point {
  const way = flatWay({ x: at.x - center.x, y: at.y - center.y }, view);
  return { x: center.x + way.x, y: center.y + way.y };
}

/** How large the upright rectangle round a turned one is. */
export function roundTurned(
  { width, height }: { width: number; height: number },
  { turn }: Pick<ViewTurn, 'turn'>,
) {
  const [sin, cos] = sides(turn).map(Math.abs);
  return {
    width: width * cos + height * sin,
    height: width * sin + height * cos,
  };
}

/** The upright rectangle round a box of the screen, in the picture's own directions. */
export function flatBounds(box: Box, center: Point, view: ViewTurn): Box {
  const { width, height } = roundTurned(box, view);
  const middle = flatPoint(
    { x: box.left + box.width / 2, y: box.top + box.height / 2 },
    center,
    view,
  );
  return {
    left: middle.x - width / 2,
    top: middle.y - height / 2,
    width,
    height,
  };
}

/** The stage whose view is turned, and the point of the page it is turned round. */
let now: (ViewTurn & { stage: Element; center: Point }) | null = null;

/** Said by the stage as it is laid out; null for one that stands upright or went. */
export function noteStageTurn(
  stage: Element,
  turned: (ViewTurn & { center: Point }) | null,
) {
  if (turned) now = { ...turned, stage };
  else if (now?.stage === stage) now = null;
}

/** The view as it stands, for what is drawn or moved the way it is seen. */
export const stageTurn = (): ViewTurn => now ?? UPRIGHT;

const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** An arrow key as the one that goes, on the picture, most the way it is seen to; any other key itself. */
export function flatKey(key: string): string {
  const arrow = now && ARROWS[key];
  if (!arrow) return key;
  const { x, y } = flatWay(arrow, now ?? UPRIGHT);
  return Math.abs(x) >= Math.abs(y)
    ? x < 0
      ? 'ArrowLeft'
      : 'ArrowRight'
    : y < 0
      ? 'ArrowUp'
      : 'ArrowDown';
}

const asRect = ({ left, top, width, height }: Box) =>
  new DOMRect(left, top, width, height);

/** Where something on a stage would be on the page with nothing turned: what `flatAt` is measured from. The stage itself: all of it that is seen. */
export function boxOn(element: Element): DOMRect {
  const seen = element.getBoundingClientRect();
  if (!now?.stage.contains(element)) return seen;
  if (!element.closest('[data-turned]')) {
    return asRect(flatBounds(seen, now.center, now));
  }
  const style = getComputedStyle(element);
  const [width, height] = [style.width, style.height].map(Number.parseFloat);
  const middle = flatPoint(
    { x: seen.left + seen.width / 2, y: seen.top + seen.height / 2 },
    now.center,
    now,
  );
  return asRect({
    left: middle.x - width / 2,
    top: middle.y - height / 2,
    width,
    height,
  });
}

/** A place `flatAt` or `boxOn` said, where it is seen on the page. */
export function onScreen(at: Point): Point {
  if (!now) return at;
  const { center } = now;
  const way = seenWay({ x: at.x - center.x, y: at.y - center.y }, now);
  return { x: center.x + way.x, y: center.y + way.y };
}

/** Where a press on a stage would be on the page with nothing turned. */
export function flatAt(event: {
  clientX: number;
  clientY: number;
  target?: EventTarget | null;
}): Point {
  const at = { x: event.clientX, y: event.clientY };
  if (!now) return at;
  // Over another stage (a dialog's), nothing is turned.
  const on =
    event.target instanceof Element && event.target.closest('[data-stage]');
  return on && on !== now.stage ? at : flatPoint(at, now.center, now);
}
