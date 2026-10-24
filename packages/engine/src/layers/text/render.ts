import { type AppearanceEntry, appearanceStack } from '../../core/appearance';
import { placeContext, placementLinear } from '../../core/placement';
import type { Placement, Rect, Size } from '../../core/types';
import { activeEffects } from '../../core/vector-effects';
import { pathExtent, tracePath } from '../../core/vector-path';
import { createCanvas } from '../../render/canvas';
import { drawMapped } from '../../render/distort';
import {
  type AppearanceHost,
  appearancePaints,
  entryMarks,
  entryPaint,
} from '../appearance';
import type { LayerRenderer } from '../define';
import { paintEntry, paintMarks } from '../paint';
import { ensureFont } from './fonts';
import { ensureHyphenation } from './hyphenation';
import {
  blockSize,
  contextMeasurer,
  lineHeightOf,
  setFont,
  textLines,
} from './layout';
import type { TextOutline } from './outline';
import { featuredOutline, hasFeatures } from './outline-fonts';
import { type PlannedLine, planText, type TextPlan, warpPoint } from './plan';
import { fontsOf } from './rich';
import type { text } from './spec';
import { textBox } from './vector';

export type Props = Parameters<LayerRenderer<typeof text.props>>[1];

export type Drawn = Pick<TextPlan, 'lines' | 'pieces' | 'styles' | 'rules'>;

/**
 * Draws every line or piece of text with `paint`, each from its own place,
 * then its underlines and strikethroughs with `bar`. Styled pieces set
 * their own font first, and their own color when `own`. With `only`, just
 * the lines, pieces and bars of the styles it keeps (plain lines have
 * none: `undefined`).
 */
export function eachText(
  context: OffscreenCanvasRenderingContext2D,
  plan: Drawn,
  paint: (text: string, x: number, y: number) => void,
  bar: (x: number, y: number, width: number, height: number) => void,
  own: boolean,
  only?: (style: number | undefined) => boolean,
) {
  if (!plan.pieces) {
    if (only && !only(undefined)) return;
    for (const line of plan.lines) paint(line.text, line.x, line.y);
    return;
  }
  const { styles } = plan;
  let set = -1;
  const style = (index: number | undefined) => {
    if (!styles || index === undefined) return;
    const found = styles[index];
    if (index !== set) {
      setFont(context, found.props as Props, found.px);
      set = index;
    }
    if (own) {
      context.fillStyle = found.color;
      context.strokeStyle = found.color;
    }
  };
  for (const piece of plan.pieces) {
    if (only && !only(piece.s)) continue;
    style(piece.s);
    context.save();
    const [a, b, c, d] = piece.m;
    context.transform(a, b, c, d, piece.x, piece.y);
    paint(piece.text, 0, 0);
    context.restore();
  }
  for (const rule of plan.rules ?? []) {
    if (only && !only(rule.s)) continue;
    style(rule.s);
    bar(rule.x, rule.y, rule.width, rule.height);
  }
}

/**
 * Text set in `blocks` (one, or a tile each), in its own units: its
 * appearance's entries behind, the outline, the letters with their shadow,
 * then the entries over them; a gradient runs across `box`.
 */
function drawBlock(
  context: OffscreenCanvasRenderingContext2D,
  blocks: readonly Drawn[],
  px: number,
  props: Props,
  box: Rect,
) {
  const every = (
    to: OffscreenCanvasRenderingContext2D,
    how: 'fill' | 'stroke',
    own = false,
  ) => {
    for (const block of blocks) {
      eachText(
        to,
        block,
        (text, x, y) =>
          how === 'fill' ? to.fillText(text, x, y) : to.strokeText(text, x, y),
        (x, y, w, h) =>
          how === 'fill' ? to.fillRect(x, y, w, h) : to.strokeRect(x, y, w, h),
        own,
      );
    }
  };
  const { under, over } = appearancePaints(
    props.appearance,
    px / 100,
    textBox(box),
  );
  for (const entry of under) paintEntry(context, entry, every);
  if (props.outline !== 'transparent') {
    context.save();
    context.lineJoin = 'round';
    context.strokeStyle = props.outline;
    context.lineWidth = (px * props.outlineWidth) / 100;
    every(context, 'stroke');
    context.restore();
  }
  context.save();
  if (props.shadow) {
    context.shadowColor = 'rgba(0,0,0,0.55)';
    context.shadowBlur = px * 0.18;
    context.shadowOffsetY = px * 0.06;
  }
  context.fillStyle = props.color;
  every(context, 'fill', true);
  context.restore();
  for (const entry of over) paintEntry(context, entry, every);
}

/** A plan drawn in its own units: the box behind, then the text. */
function drawPlan(
  context: OffscreenCanvasRenderingContext2D,
  plan: TextPlan,
  props: Props,
) {
  setFont(context, props, plan.px);
  if (plan.background) {
    const { x, y, width: w, height: h, radius } = plan.background;
    context.fillStyle = props.background;
    context.beginPath();
    context.roundRect(x, y, w, h, radius);
    context.fill();
  }
  // Pieces are set from their baseline, lines from their top.
  context.textAlign = plan.pieces ? 'left' : plan.align;
  context.textBaseline = plan.pieces ? 'alphabetic' : 'top';
  drawBlock(context, [plan], plan.px, props, plan.block);
}

/** From the plan's units to the image's: the box's mirror, slant and turn. */
export function planToImage(plan: TextPlan, props: Props) {
  const [a, b, c, d] =
    props.position === 'free'
      ? placementLinear(props.placement as Placement)
      : [
          Math.cos(plan.angle),
          Math.sin(plan.angle),
          -Math.sin(plan.angle),
          Math.cos(plan.angle),
        ];
  return (x: number, y: number): [number, number] => [
    plan.cx + a * x + c * y,
    plan.cy + b * x + d * y,
  ];
}

/**
 * Warped text: the block drawn flat on its own canvas, a little past its
 * rect for the letters that reach out of it, then bent onto the image
 * through the warp, as a picture is.
 */
function drawWarped(plan: TextPlan, props: Props, image: Size) {
  const bend = warpPoint(plan);
  const { block, px } = plan;
  const reach = px * 0.6;
  const x0 = block.x - reach;
  const y0 = block.y - reach;
  const width = Math.max(1, Math.ceil(block.width + reach * 2));
  const height = Math.max(1, Math.ceil(block.height + reach * 2));
  const [flat, context] = createCanvas(width, height);
  context.translate(-x0, -y0);
  drawPlan(context, plan, props);
  const place = planToImage(plan, props);
  return drawMapped(
    flat,
    (s, t) => {
      const x = x0 + s * width;
      const y = y0 + t * height;
      const [bx, by] = bend ? bend(x, y) : [x, y];
      return place(bx, by);
    },
    image,
    24,
  );
}

/**
 * Text with OpenType features, drawn from its letters' outlines (the
 * canvas can't set them): the box behind, the outline, the letters with
 * their shadow, as the canvas draws text.
 */
function drawOutline(outline: TextOutline, props: Props, image: Size) {
  const [canvas, context] = createCanvas(image.width, image.height);
  if (props.position === 'free') {
    placeContext(context, props.placement, image);
  } else {
    context.translate(outline.cx, outline.cy);
    context.rotate(outline.angle);
  }
  const shape = (path: TextOutline['path']) => {
    const drawn = new Path2D();
    tracePath(drawn, path, (point) => point);
    return drawn;
  };
  const { background, backgroundPath, px } = outline;
  if (backgroundPath || background) {
    context.fillStyle = props.background;
    if (backgroundPath) context.fill(shape(backgroundPath));
    else if (background) {
      context.beginPath();
      context.roundRect(
        background.x,
        background.y,
        background.width,
        background.height,
        background.radius,
      );
      context.fill();
    }
  }
  const letters = shape(outline.path);
  const every = (
    to: OffscreenCanvasRenderingContext2D,
    how: 'fill' | 'stroke',
  ) => (how === 'fill' ? to.fill(letters) : to.stroke(letters));
  const box = textBox(outline.block ?? pathExtent(outline.path));
  // An entry with effects of its own is drawn on its pieces of the
  // letters, as the vector files draw it; the rest fill or stroke them.
  const host: AppearanceHost = {
    path: outline.path,
    trace: (to) => tracePath(to, outline.path, (point) => point),
    fills: true,
    corners: true,
    unit: px / 100,
    box,
    plain: true,
  };
  const drawEntry = (entry: AppearanceEntry) => {
    if (activeEffects(entry.effects).length) {
      paintMarks(context, entryMarks(entry, host));
      return;
    }
    const paint = entryPaint(entry, px / 100, box);
    if (paint) paintEntry(context, paint, every);
  };
  const { under, over } = appearanceStack(props.appearance);
  for (const entry of under) drawEntry(entry);
  if (props.outline !== 'transparent') {
    context.save();
    context.lineJoin = 'round';
    context.strokeStyle = props.outline;
    context.lineWidth = (px * props.outlineWidth) / 100;
    context.stroke(letters);
    context.restore();
  }
  context.save();
  if (props.shadow) {
    context.shadowColor = 'rgba(0,0,0,0.55)';
    context.shadowBlur = px * 0.18;
    context.shadowOffsetY = px * 0.06;
  }
  context.fillStyle = props.color;
  if (outline.parts) {
    // Each color's letters in it; the shadow falls from each.
    for (const part of outline.parts) {
      context.fillStyle = part.color;
      context.fill(shape(part.path));
    }
  } else context.fill(letters);
  context.restore();
  for (const entry of over) drawEntry(entry);
  return canvas;
}

/** An overlay: only the text, on a clear canvas the size of the input. */
export const renderText: LayerRenderer<typeof text.props> = async (
  input,
  props,
) => {
  const lines = textLines(props);
  // Nothing to draw leaves the input as it is.
  if (!lines.length) return input;
  if (hasFeatures(props)) {
    const outline = await featuredOutline(props, input);
    if (outline) return drawOutline(outline, props, input);
  }
  // Google families load first, only for these letters, and the patterns
  // words break by.
  await Promise.all([
    ensureHyphenation(props),
    ...fontsOf(props).map((font) =>
      ensureFont(
        font.props.font,
        font.props.weight,
        font.text,
        font.props.italic,
      ),
    ),
  ]);
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.textBaseline = 'top';

  if (!props.repeat) {
    const plan = planText(props, input, contextMeasurer(context, props));
    if (!plan) return canvas;
    if (plan.warp) return drawWarped(plan, props, input);
    if (props.position === 'free') {
      // The box with its mirror and slant, as every boxed layer.
      placeContext(context, props.placement, input);
    } else {
      context.translate(plan.cx, plan.cy);
      context.rotate(plan.angle);
    }
    drawPlan(context, plan, props);
    return canvas;
  }

  // Tiled across the image, like a watermark.
  const short = Math.min(width, height);
  const lineHeight = lineHeightOf(props);
  const px = (short * props.size) / 100;
  setFont(context, props, px);
  const block = blockSize(context, lines, px, lineHeight);
  context.textAlign = 'center';
  const stepX = block.width * (1 + props.gap / 100);
  const stepY = block.height * (1 + props.gap / 100) + px;
  const reach = Math.hypot(width, height) / 2;
  context.translate(width / 2, height / 2);
  context.rotate((props.angle * Math.PI) / 180);
  const tiles: Drawn[] = [];
  for (let row = 0, y = -reach; y < reach; row++, y += stepY) {
    const shift = row % 2 ? stepX / 2 : 0;
    for (let x = -reach - shift; x < reach + stepX; x += stepX) {
      const tile: PlannedLine[] = lines.map((text, i) => ({
        text,
        x,
        y: y + i * px * lineHeight,
      }));
      tiles.push({ lines: tile, pieces: null });
    }
  }
  // Each entry once over every tile; a gradient across the whole picture.
  drawBlock(context, tiles, px, props, {
    x: -reach,
    y: -reach,
    width: reach * 2,
    height: reach * 2,
  });
  return canvas;
};
