import {
  type AppearanceEntry,
  appearanceStack,
} from '../../core/path/appearance';
import { activeEffects } from '../../core/path/vector-effects';
import { pathExtent, tracePath } from '../../core/path/vector-path';
import {
  type Affine,
  multiplyAffine,
  translateAffine,
} from '../../core/place/affine';
import type { Rect, Size } from '../../core/types';
import { createCanvas } from '../../render/canvas';
import {
  blurReach,
  type CoverCanvas,
  type Drawing,
  type DrawPaint,
  type DrawSink,
  opaqueStyle,
  rgbaOfColor,
} from '../../render/drawing';
import { drawnPicture } from '../../render/gpu/paint/drawing';
import { drawnFromValues } from '../../render/gpu/paint/kept-drawings';
import type { GpuRenderer } from '../../render/gpu/renderer';
import {
  type AppearanceHost,
  appearancePaints,
  type EntryPaint,
  entryMarks,
  entryPaint,
} from '../appearance';
import { strokeStyle } from '../paint';
import { drawMarks, gradientPaint, placeTransform } from '../paint-ops';
import { isPlainMix } from '../vector';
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
import { type Drawn, eachText, type Props, planToImage } from './plan-draw';
import { fontsOf } from './rich';
import { text } from './spec';
import { textBox } from './vector';

/*
 * Worker only. Text on the GPU (`render.ts`): the same plan, the same
 * canvas calls drawing each part's coverage (the box behind, the
 * appearance's entries, the outline, the shadow, the letters of each
 * color), their paint laid on in floats (`render/drawing.ts`). The canvas
 * draws a shadow under each call; here it is the letters' coverage
 * softened (three box blurs of the same sigma, half the canvas's
 * `shadowBlur`), laid once under all of them. Warped text is drawn flat
 * and bent as a picture is, as the 8-bit engine bends it. An overlay: the
 * engine lays it over the picture.
 */

type Ctx = OffscreenCanvasRenderingContext2D;
type How = 'fill' | 'stroke';

/** How the canvas's shadow falls: its color, and how far down and how soft, per pixel of text size. */
const SHADOW = { rgba: [0, 0, 0, 0.55], down: 0.06, blur: 0.18 } as const;

/** Some text's letters, as the drawing draws them through a transform. */
type Letters = {
  /** Sets the context's font, alignment and baseline as the letters are set. */
  prepare: (ctx: Ctx) => void;
  /**
   * Draws the letters (and their bars), filled or stroked in the context's
   * style; with `color`, only the ones of that color.
   */
  draw: (ctx: Ctx, how: How, color?: string) => void;
  /** Draws every letter filled in its own color, alpha and all: what casts the shadow. */
  own: (ctx: Ctx) => void;
  /** The letters' colors. */
  colors: readonly string[];
  /** Text size in pixels of its units. */
  px: number;
};

/** A paint for a fill or a stroke color, or a gradient through `transform`. */
function entryPaintOf(
  entry: EntryPaint,
  transform: Affine,
): { paint: DrawPaint; style: string } | null {
  const fill = entry.fill;
  const gradient =
    fill && (fill.type === 'linear' || fill.type === 'radial')
      ? fill
      : (entry.stroke?.gradient ?? null);
  if (gradient) {
    const paint = gradientPaint(gradient, transform);
    return paint ? { paint, style: '#000000' } : null;
  }
  const color = entry.stroke
    ? entry.stroke.color
    : fill?.type === 'color'
      ? fill.color
      : null;
  if (color === null) return null;
  return {
    paint: { type: 'color', rgba: rgbaOfColor(color) },
    style: opaqueStyle(color),
  };
}

/**
 * One appearance entry (`paintEntry`): the letters filled or stroked
 * whole, moved by its mix, painted with its color or gradient, laid on at
 * its opacity and blend.
 */
function drawEntry(
  sink: DrawSink,
  cover: CoverCanvas,
  entry: EntryPaint,
  letters: Letters,
  transform: Affine,
) {
  const { mix } = entry;
  const moved =
    mix.dx || mix.dy
      ? multiplyAffine(transform, translateAffine(mix.dx, mix.dy))
      : transform;
  const found = entryPaintOf(entry, moved);
  if (!found) return;
  const lay = () => {
    const drawn = cover.draw(null, moved, (ctx) => {
      letters.prepare(ctx);
      if (entry.stroke) {
        strokeStyle(ctx, entry.stroke, entry.stroke.width);
        ctx.strokeStyle = found.style;
        letters.draw(ctx, 'stroke');
      } else {
        ctx.fillStyle = found.style;
        letters.draw(ctx, 'fill');
      }
    });
    if (drawn) sink.paint(drawn, found.paint);
  };
  if (isPlainMix(mix)) lay();
  else sink.group(mix.opacity, mix.blend, lay);
}

/** The letters' outline, round at the corners. */
function drawOutline(
  sink: DrawSink,
  cover: CoverCanvas,
  letters: Letters,
  props: Props,
  transform: Affine,
) {
  if (props.outline === 'transparent') return;
  const drawn = cover.draw(null, transform, (ctx) => {
    letters.prepare(ctx);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = opaqueStyle(props.outline);
    ctx.lineWidth = (letters.px * props.outlineWidth) / 100;
    letters.draw(ctx, 'stroke');
  });
  if (drawn)
    sink.paint(drawn, { type: 'color', rgba: rgbaOfColor(props.outline) });
}

/** The letters with their shadow under them: the shadow, then each color's letters. */
function drawLetters(
  sink: DrawSink,
  cover: CoverCanvas,
  letters: Letters,
  props: Props,
  transform: Affine,
) {
  const { px } = letters;
  if (props.shadow) {
    // The canvas's shadow is in pixels: moved down, softened, unturned.
    const blur = (px * SHADOW.blur) / 2;
    const drawn = cover.draw(
      null,
      multiplyAffine(translateAffine(0, px * SHADOW.down), transform),
      (ctx) => {
        letters.prepare(ctx);
        letters.own(ctx);
      },
      blurReach(blur),
    );
    if (drawn) sink.paint(drawn, { type: 'color', rgba: SHADOW.rgba }, blur);
  }
  for (const color of letters.colors) {
    const drawn = cover.draw(null, transform, (ctx) => {
      letters.prepare(ctx);
      ctx.fillStyle = opaqueStyle(color);
      letters.draw(ctx, 'fill', color);
    });
    if (drawn) sink.paint(drawn, { type: 'color', rgba: rgbaOfColor(color) });
  }
}

/** Text set in `blocks` (`render.ts`'s `drawBlock`): entries behind, the outline, the letters, entries over. */
function drawBlock(
  sink: DrawSink,
  cover: CoverCanvas,
  letters: Letters,
  props: Props,
  box: Rect,
  transform: Affine,
) {
  const { under, over } = appearancePaints(
    props.appearance,
    letters.px / 100,
    textBox(box),
  );
  for (const entry of under) drawEntry(sink, cover, entry, letters, transform);
  drawOutline(sink, cover, letters, props, transform);
  drawLetters(sink, cover, letters, props, transform);
  for (const entry of over) drawEntry(sink, cover, entry, letters, transform);
}

/** The letters of planned blocks (lines or pieces), set as `prepare` sets the context. */
function plannedLetters(
  blocks: readonly Drawn[],
  props: Props,
  px: number,
  prepare: (ctx: Ctx) => void,
): Letters {
  const colorOf = (block: Drawn, s: number | undefined) =>
    block.styles && s !== undefined ? block.styles[s].color : props.color;
  const colors = new Set<string>();
  for (const block of blocks) {
    if (!block.pieces) colors.add(props.color);
    for (const piece of block.pieces ?? []) colors.add(colorOf(block, piece.s));
    for (const rule of block.rules ?? []) colors.add(colorOf(block, rule.s));
  }
  const each = (ctx: Ctx, how: How, own: boolean, color?: string) => {
    for (const block of blocks) {
      eachText(
        ctx,
        block,
        (line, x, y) =>
          how === 'fill'
            ? ctx.fillText(line, x, y)
            : ctx.strokeText(line, x, y),
        (x, y, w, h) =>
          how === 'fill'
            ? ctx.fillRect(x, y, w, h)
            : ctx.strokeRect(x, y, w, h),
        own,
        color === undefined ? undefined : (s) => colorOf(block, s) === color,
      );
    }
  };
  return {
    prepare,
    draw: (ctx, how, color) => each(ctx, how, false, color),
    own: (ctx) => {
      ctx.fillStyle = props.color;
      each(ctx, 'fill', true);
    },
    colors: [...colors],
    px,
  };
}

/** A plan's own drawing (`drawPlan`), through `transform`: the box behind, then the text. */
function drawPlan(
  sink: DrawSink,
  cover: CoverCanvas,
  plan: TextPlan,
  props: Props,
  transform: Affine,
) {
  const prepare = (ctx: Ctx) => {
    setFont(ctx, props, plan.px);
    // Pieces are set from their baseline, lines from their top.
    ctx.textAlign = plan.pieces ? 'left' : plan.align;
    ctx.textBaseline = plan.pieces ? 'alphabetic' : 'top';
  };
  const { background } = plan;
  if (background) {
    const drawn = cover.draw(null, transform, (ctx) => {
      ctx.fillStyle = opaqueStyle(props.background);
      ctx.beginPath();
      ctx.roundRect(
        background.x,
        background.y,
        background.width,
        background.height,
        background.radius,
      );
      ctx.fill();
    });
    if (drawn) {
      sink.paint(drawn, { type: 'color', rgba: rgbaOfColor(props.background) });
    }
  }
  const letters = plannedLetters([plan], props, plan.px, prepare);
  drawBlock(sink, cover, letters, props, plan.block, transform);
}

/** Warped text (`drawWarped`): the block drawn flat, a little past its rect, bent onto the image. */
function drawWarped(sink: DrawSink, plan: TextPlan, props: Props) {
  const bend = warpPoint(plan);
  const { block, px } = plan;
  const reach = px * 0.6;
  const x0 = block.x - reach;
  const y0 = block.y - reach;
  const width = Math.max(1, Math.ceil(block.width + reach * 2));
  const height = Math.max(1, Math.ceil(block.height + reach * 2));
  const place = planToImage(plan, props);
  sink.mapped(
    width,
    height,
    (flat, cover) =>
      drawPlan(flat, cover, plan, props, translateAffine(-x0, -y0)),
    (s, t) => {
      const x = x0 + s * width;
      const y = y0 + t * height;
      const [bx, by] = bend ? bend(x, y) : [x, y];
      return place(bx, by);
    },
    24,
  );
}

/** Text tiled across the image, like a watermark (`renderText`'s repeat). */
function repeatDrawing(image: Size, props: Props, lines: string[]): Drawing {
  const { width, height } = image;
  const short = Math.min(width, height);
  const lineHeight = lineHeightOf(props);
  const px = (short * props.size) / 100;
  const [, measure] = createCanvas(1, 1);
  setFont(measure, props, px);
  const block = blockSize(measure, lines, px, lineHeight);
  const stepX = block.width * (1 + props.gap / 100);
  const stepY = block.height * (1 + props.gap / 100) + px;
  const reach = Math.hypot(width, height) / 2;
  const angle = (props.angle * Math.PI) / 180;
  const transform: Affine = [
    Math.cos(angle),
    Math.sin(angle),
    -Math.sin(angle),
    Math.cos(angle),
    width / 2,
    height / 2,
  ];
  const tiles: Drawn[] = [];
  for (let row = 0, y = -reach; y < reach; row++, y += stepY) {
    const shift = row % 2 ? stepX / 2 : 0;
    for (let x = -reach - shift; x < reach + stepX; x += stepX) {
      const tile: PlannedLine[] = lines.map((line, i) => ({
        text: line,
        x,
        y: y + i * px * lineHeight,
      }));
      tiles.push({ lines: tile, pieces: null });
    }
  }
  const letters = plannedLetters(tiles, props, px, (ctx) => {
    setFont(ctx, props, px);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
  });
  // Each entry once over every tile; a gradient across the whole picture.
  const box = { x: -reach, y: -reach, width: reach * 2, height: reach * 2 };
  return (sink, cover) =>
    drawBlock(sink, cover, letters, props, box, transform);
}

/** Text with OpenType features, drawn from its letters' outlines (`drawOutline`). */
function outlineDrawing(
  outline: TextOutline,
  props: Props,
  image: Size,
): Drawing {
  const transform: Affine =
    props.position === 'free'
      ? placeTransform(props.placement, image)
      : [
          Math.cos(outline.angle),
          Math.sin(outline.angle),
          -Math.sin(outline.angle),
          Math.cos(outline.angle),
          outline.cx,
          outline.cy,
        ];
  const shape = (path: TextOutline['path']) => {
    const drawn = new Path2D();
    tracePath(drawn, path, (point) => point);
    return drawn;
  };
  const all = shape(outline.path);
  const parts = outline.parts?.map((part) => ({
    color: part.color,
    path: shape(part.path),
  }));
  const { background, backgroundPath, px } = outline;
  const letters: Letters = {
    prepare: () => {},
    draw: (ctx, how, color) => {
      const drawn =
        color === undefined || !parts
          ? [all]
          : parts
              .filter((part) => part.color === color)
              .map((part) => part.path);
      for (const path of drawn) {
        if (how === 'fill') ctx.fill(path);
        else ctx.stroke(path);
      }
    },
    own: (ctx) => {
      if (!parts) {
        ctx.fillStyle = props.color;
        ctx.fill(all);
        return;
      }
      for (const part of parts) {
        ctx.fillStyle = part.color;
        ctx.fill(part.path);
      }
    },
    colors: parts
      ? [...new Set(parts.map((part) => part.color))]
      : [props.color],
    px,
  };
  const box = textBox(outline.block ?? pathExtent(outline.path));
  const host: AppearanceHost = {
    path: outline.path,
    trace: (to) => tracePath(to, outline.path, (point) => point),
    fills: true,
    corners: true,
    unit: px / 100,
    box,
    plain: true,
  };
  return (sink, cover) => {
    if (backgroundPath || background) {
      const drawn = cover.draw(null, transform, (ctx) => {
        ctx.fillStyle = opaqueStyle(props.background);
        if (backgroundPath) ctx.fill(shape(backgroundPath));
        else if (background) {
          ctx.beginPath();
          ctx.roundRect(
            background.x,
            background.y,
            background.width,
            background.height,
            background.radius,
          );
          ctx.fill();
        }
      });
      if (drawn) {
        sink.paint(drawn, {
          type: 'color',
          rgba: rgbaOfColor(props.background),
        });
      }
    }
    // An entry with effects of its own is drawn on its pieces of the
    // letters; the rest fill or stroke them whole.
    const entry = (found: AppearanceEntry) => {
      if (activeEffects(found.effects).length) {
        drawMarks(sink, cover, entryMarks(found, host), transform);
        return;
      }
      const paint = entryPaint(found, px / 100, box);
      if (paint) drawEntry(sink, cover, paint, letters, transform);
    };
    const { under, over } = appearanceStack(props.appearance);
    for (const found of under) entry(found);
    drawOutline(sink, cover, letters, props, transform);
    drawLetters(sink, cover, letters, props, transform);
    for (const found of over) entry(found);
  };
}

/**
 * What a text layer draws, its fonts loaded first, as `renderText` sets
 * it; null when it has no text (the input is left as it is).
 */
export async function textDrawing(
  image: Size,
  props: Props,
): Promise<Drawing | null> {
  const lines = textLines(props);
  if (!lines.length) return null;
  if (hasFeatures(props)) {
    const outline = await featuredOutline(props, image);
    if (outline) return outlineDrawing(outline, props, image);
  }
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
  if (props.repeat) return repeatDrawing(image, props, lines);
  const [, measure] = createCanvas(1, 1);
  const plan = planText(props, image, contextMeasurer(measure, props));
  if (!plan) return () => {};
  if (plan.warp) return (sink) => drawWarped(sink, plan, props);
  const transform: Affine =
    props.position === 'free'
      ? placeTransform(props.placement, image)
      : [
          Math.cos(plan.angle),
          Math.sin(plan.angle),
          -Math.sin(plan.angle),
          Math.cos(plan.angle),
          plan.cx,
          plan.cy,
        ];
  return (sink, cover) => drawPlan(sink, cover, plan, props, transform);
}

const drawText: GpuRenderer<typeof text.props> = async (
  input,
  props,
  context,
) => {
  const drawing = await textDrawing(input, props);
  if (!drawing) return input;
  return drawnPicture(context.device, input.width, input.height, drawing);
};

/** Kept while its values stay (`drawnFromValues`): it draws from them alone. */
export const gpuText = drawnFromValues(text, drawText);
