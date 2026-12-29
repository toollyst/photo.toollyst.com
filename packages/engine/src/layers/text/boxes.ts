import { placementLinear } from '../../core/placement';
import type { Placement, Size } from '../../core/types';
import { ensureFont } from './fonts';
import { ensureHyphenation } from './hyphenation';
import {
  contextMeasurer,
  isOnPath,
  isVertical,
  anchoredBox as plainAnchoredBox,
  textAspect as plainTextAspect,
  wrappedTextFit as plainWrappedTextFit,
} from './layout';
import { planText } from './plan';
import { fontsOf, isRich } from './rich';

/*
 * The boxes the canvas handles keep text in, measured where text can be
 * (the main thread): plain text by its lines (layout.ts), text with styled
 * ranges or justified lines by laying it out as the worker does.
 */

let context: OffscreenCanvasRenderingContext2D | null | undefined;

/** Text laid out on this thread, as the worker draws it; null where it can't be measured. */
function planHere(props: Record<string, unknown>, image: Size) {
  // The patterns words break by load for the next measure; until then words stay whole.
  void ensureHyphenation(props);
  for (const font of fontsOf(props)) {
    // A Google family loads for the next measure; until then the fallback measures.
    void ensureFont(
      font.props.font,
      font.props.weight,
      font.text,
      font.props.italic,
    );
  }
  if (typeof OffscreenCanvas === 'undefined') return null;
  context ??= new OffscreenCanvas(1, 1).getContext('2d');
  if (!context) return null;
  return planText(props, image, contextMeasurer(context, props as never));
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
