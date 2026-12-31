import { placementLinear } from '../../core/place/placement';
import type { Placement, Size } from '../../core/types';
import { isFlowed } from './flow';
import { ensureFont, fontEpoch } from './fonts';
import { ensureHyphenation, heldHyphenator, hyphenates } from './hyphenation';
import {
  contextMeasurer,
  isOnPath,
  isVertical,
  measuringContext,
  anchoredBox as plainAnchoredBox,
  textAspect as plainTextAspect,
  wrappedTextFit as plainWrappedTextFit,
} from './layout';
import { lettersOf, type TextLetters, withLetters } from './letters';
import { featuredMeasurer } from './outline-fonts';
import {
  boundsBox,
  cellsBounds,
  type Measurer,
  piecesCells,
  planText,
  type TextPlan,
} from './plan';
import { fontsOf, isRich } from './rich';

/*
 * The boxes the canvas handles keep text in, measured where text can be
 * (the main thread): plain text by its lines (layout.ts), text with styled
 * ranges or justified lines by laying it out as the worker does.
 */

/** What text is measured with on this thread, as the worker draws it; null where it can't be. */
function measurerHere(props: Record<string, unknown>): Measurer | null {
  const context = measuringContext();
  if (!context) return null;
  return featuredMeasurer(props) ?? contextMeasurer(context, props as never);
}

/** What of a text its layout doesn't follow. */
const PAINT = new Set([
  'color',
  'outline',
  'outlineWidth',
  'shadow',
  'appearance',
  'effects',
  'opacity',
  'blend',
]);
/** The layouts made last: one text is asked about in several places at a time. */
const plans = new Map<string, TextPlan | null>();
const MOST_PLANS = 12;
let plansEpoch = -1;

/** Text laid out on this thread, as the worker draws it; null where it can't be measured. */
function planHere(props: Record<string, unknown>, image: Size) {
  const own = Object.fromEntries(
    Object.entries(props).filter(([name]) => !PAINT.has(name)),
  );
  const key = JSON.stringify([image.width, image.height, own]);
  if (plansEpoch !== fontEpoch()) {
    plans.clear();
    plansEpoch = fontEpoch();
  }
  let plan = plans.get(key);
  if (plan !== undefined) return plan;
  // The patterns words break by load for the next measure; until then words stay whole.
  if (hyphenates(props) && !heldHyphenator(props.hyphenLanguage)) {
    void ensureHyphenation(props).then(() => plans.clear());
  }
  for (const font of fontsOf(props)) {
    // A Google family loads for the next measure; until then the fallback measures.
    void ensureFont(
      font.props.font,
      font.props.weight,
      font.text,
      font.props.italic,
    );
  }
  const measure = measurerHere(props);
  plan = measure && planText(props, image, measure);
  if (plans.size >= MOST_PLANS) {
    const [oldest] = plans.keys();
    plans.delete(oldest);
  }
  plans.set(key, plan);
  return plan;
}

/**
 * Width / height of the text as drawn in its box, or 0 when there is nothing
 * to measure. The canvas handles keep the box this shape.
 */
export function textAspect(props: Record<string, unknown>): number {
  if (!isRich(props)) return plainTextAspect(props);
  if (props.fit === 'wrap' || isOnPath(props)) return 0;
  // Set at its size in a fixed spot: the block's shape, whatever the size.
  const plan = planHere(
    { ...props, position: 'center', margin: 0, size: 10 },
    { width: 1000, height: 1000 },
  );
  return plan && plan.block.height > 0
    ? plan.block.width / plan.block.height
    : 0;
}

/**
 * How text wrapped in its box (`fit: 'wrap'`) comes out in `image`, as the
 * worker draws it: the height its lines take with any background box, in
 * 0–1 units of the image, and whether a word wider than the box had to
 * break. For vertical type, whose columns run across the box, the height
 * is the box's times how much wider than it the columns are. `null` when
 * the text is not wrapped or can't be measured here.
 */
export function wrappedTextFit(
  props: Record<string, unknown>,
  image: Size,
): { height: number; broken: boolean } | null {
  if (!isRich(props)) return plainWrappedTextFit(props, image);
  if (props.repeat === true || props.position !== 'free') return null;
  if (props.fit !== 'wrap' || isOnPath(props)) return null;
  const plan = planHere(props, image);
  if (!plan) return null;
  const placement = props.placement as Placement;
  const broken = plan.broken === true;
  if (isVertical(props)) {
    const boxWidth = placement.width * image.width;
    const need = (boxWidth / 2 - plan.block.x) / Math.max(1e-9, boxWidth);
    return { height: placement.height * need, broken };
  }
  const boxHeight = placement.height * image.height;
  const need = plan.block.y + plan.block.height + boxHeight / 2;
  return { height: need / image.height, broken };
}

/**
 * The box text in a fixed spot (e.g. bottom right) is drawn in, in 0–1 units
 * of `image`, as `free` placement would draw it: the same size and place.
 * `null` when there is nothing to measure. Lets such text be dragged: it
 * then becomes free, starting where it was.
 */
export function anchoredBox(
  props: Record<string, unknown>,
  image: Size,
): Placement | null {
  if (!isRich(props)) return plainAnchoredBox(props, image);
  if (props.repeat === true || props.position === 'free') return null;
  const plan = planHere(props, image);
  if (!plan) return null;
  const { block } = plan;
  return {
    x: block.x / image.width,
    y: block.y / image.height,
    width: block.width / image.width,
    height: block.height / image.height,
    rotation: 0,
  };
}

/**
 * The box a text's warp bends, as it was before it: its block with any box
 * behind, where it is drawn in `image`. Null for text a warp doesn't bend
 * (along a path, repeated) and where text can't be measured.
 */
export function textBlock(
  props: Record<string, unknown>,
  image: Size,
): Placement | null {
  if (props.repeat === true || isOnPath(props)) return null;
  const plan = planHere(props, image);
  if (!plan?.block.width || !plan.block.height) return null;
  const { block, cx, cy, angle } = plan;
  const free = props.position === 'free';
  const own = free ? (props.placement as Placement) : null;
  const middle = {
    x: block.x + block.width / 2,
    y: block.y + block.height / 2,
  };
  // Where its middle is drawn: turned, mirrored and slanted with its box.
  const [a, b, c, d] = own
    ? placementLinear(own)
    : [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle)];
  const { corners: _corners, warp: _warp, ...plain } = own ?? {};
  return {
    ...plain,
    x: (cx + a * middle.x + c * middle.y - block.width / 2) / image.width,
    y: (cy + b * middle.x + d * middle.y - block.height / 2) / image.height,
    width: block.width / image.width,
    height: block.height / image.height,
    rotation: own ? own.rotation : (angle * 180) / Math.PI,
  };
}

/** How text drawn in pieces comes out in `image` (`pathTextFit`, `flowedTextFit`). */
export type PiecedTextFit = {
  /** Letters left out: past the path's end, or overset. */
  hidden: number;
  /** The box round the letters. */
  box: Placement | null;
  /** Each piece's em as four corners in `image`'s pixels. */
  cells: [number, number][][];
};

/** A plan's pieces as `PiecedTextFit` says them. */
function piecedFit(
  plan: TextPlan,
  measure: Measurer,
  image: Size,
): PiecedTextFit {
  const cells = piecesCells(plan, measure);
  const bounds = cellsBounds(cells);
  const cos = Math.cos(plan.angle);
  const sin = Math.sin(plan.angle);
  return {
    hidden: plan.hidden,
    box: bounds && boundsBox(plan, bounds, image),
    cells: cells.map((cell) =>
      cell.map(([x, y]): [number, number] => [
        plan.cx + x * cos - y * sin,
        plan.cy + x * sin + y * cos,
      ]),
    ),
  };
}

/**
 * How text on a path comes out in `image`, as the worker draws it: how
 * many letters run past the path's end and are left out, the box round
 * the letters, and each piece's em as four corners in `image`'s pixels
 * (`cells`: a ring of letters covers its ring, not its middle). Null when
 * the text is not on a path or can't be measured here.
 */
export function pathTextFit(
  props: Record<string, unknown>,
  image: Size,
): PiecedTextFit | null {
  if (!isOnPath(props)) return null;
  const plan = planHere(props, image);
  const measure = plan && measurerHere(props);
  return measure && piecedFit(plan, measure, image);
}

/**
 * How area type or threaded text (`isFlowed`) comes out in `image`, as the
 * worker draws it: how many letters find no line (Illustrator's overset
 * text), the box round the letters, and each line's piece as four corners
 * (`cells`: lines wrapped round a layer leave it uncovered, and run on into
 * the next box). Null when the text does not flow or can't be measured here.
 */
export function flowedTextFit(
  props: Record<string, unknown>,
  image: Size,
): PiecedTextFit | null {
  if (!isFlowed(props)) return null;
  const plan = planHere(props, image);
  const measure = plan && measurerHere(props);
  return measure && piecedFit(plan, measure, image);
}

/**
 * Where each letter of a text stands in `image`, as the worker draws it:
 * what a caret and a selection in it need. A text of nothing, or of
 * spaces, has a place for its caret too. Null for text repeated across the
 * picture, and where text can't be measured.
 */
export function textLetters(
  props: Record<string, unknown>,
  image: Size,
): TextLetters | null {
  if (props.repeat === true) return null;
  const own = withLetters(props);
  const plan = planHere(own, image);
  const measure = plan && measurerHere(own);
  return measure && lettersOf(props, plan, measure);
}

/** A box this near what its text takes up is as big as the text, not as a hand made it. */
const SNUG = 0.02;

/**
 * The box a text needs for its letters to stay as big as they were
 * `before` it was typed in or styled: text that fills its box takes as much
 * of it as it needs, held where its lines start; a paragraph's box grows
 * down (columns: to the left) with its lines, and shrinks with them when
 * it was no bigger than they were. Null when the box stays as it is, or
 * text can't be measured here.
 */
export function boxKeepingSize(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  image: Size,
  /** The letters are to be this big, in pixels, when not as they were. */
  px?: number,
): Placement | null {
  if (after.repeat === true || after.position !== 'free') return null;
  if (isOnPath(after) || isFlowed(after) || isOnPath(before)) return null;
  const old = after.placement as Placement;
  if (old.corners || old.warp) return null;
  const was = planHere(withLetters(before), image);
  if (!was) return null;
  const vertical = isVertical(after);
  const width = old.width * image.width;
  const height = old.height * image.height;
  /** The box so big, its middle so far from where it was, along it and down. */
  const moved = (w: number, h: number, x: number, y: number): Placement => {
    const [a, b, c, d] = placementLinear(old);
    return {
      ...old,
      x: old.x + (width / 2 + a * x + c * y - w / 2) / image.width,
      y: old.y + (height / 2 + b * x + d * y - h / 2) / image.height,
      width: w / image.width,
      height: h / image.height,
    };
  };
  if (after.fit === 'wrap') {
    const now = planHere(withLetters(after), image);
    if (!now) return null;
    // How far the lines reach across the way they run, from where they start.
    const needs = ({ block }: TextPlan) =>
      vertical ? width / 2 - block.x : block.y + block.height + height / 2;
    const room = vertical ? width : height;
    const snug = Math.abs(needs(was) - room) <= room * SNUG;
    const next = snug ? needs(now) : Math.max(room, needs(now));
    if (Math.abs(next - room) < 1e-6 * room) return null;
    return vertical
      ? moved(next, height, (room - next) / 2, 0)
      : moved(width, next, 0, (next - room) / 2);
  }
  const size = px ?? was.px;
  const now = planHere(
    withLetters({
      ...after,
      position: 'center',
      margin: 0,
      size: (100 * size) / Math.min(image.width, image.height),
    }),
    image,
  );
  if (!now) return null;
  const w = Math.max(now.block.width, size / 20);
  const h = Math.max(now.block.height, size / 20);
  const { block } = was;
  const align = String(after.align);
  /** Where a side of the letters is held: its start, its end or its middle. */
  const held = (from: number, size: number, next: number) =>
    align === 'left' || align === 'justify'
      ? from + next / 2
      : align === 'right' || align === 'justify-right'
        ? from + size - next / 2
        : from + size / 2;
  return vertical
    ? moved(w, h, block.x + block.width - w / 2, held(block.y, block.height, h))
    : moved(w, h, held(block.x, block.width, w), block.y + h / 2);
}
