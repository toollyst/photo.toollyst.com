import { noiseRamp } from '../core/paint/noise-gradient';
import { withStops } from '../layers/paint';
import type {
  GlowStyle,
  GradientStyle,
  LayerStyle,
  PatternLook,
  StrokeStyle,
} from '../layers/style';
import type { Alpha } from '../style/alpha';
import { bevelMasks, satinMask } from '../style/bevel';
import {
  blendsUnder,
  covered,
  dropShadowMask,
  type EffectPart,
  glowPixels,
  innerGlowMask,
  innerShadowMask,
  outerGlowMask,
  outlinedMasks,
  speckled,
  strokeBox,
  strokeMasks,
  styleReach,
  upwards,
  within,
} from '../style/effects';
import {
  patternLay,
  patternSide,
  styleGradientField,
  styleStops,
} from '../style/paint';
import { letGoOf } from './cache';
import { createCanvas } from './canvas';
import { fieldCanvas, rampCanvas, rampOf } from './gradient-field';
import { builtInTile, patternPaint } from './pattern';
import { drawnBox } from './screen/drawn';

/*
 * Worker only. A layer's style drawn from what is on it, as Photoshop
 * stacks the effects: the drop shadow, the outer glow and an outside
 * stroke under the content; the gradient overlay, the color overlay,
 * satin, the inner glow, the inner shadow and an inside stroke on it,
 * never past its edges; bevel & emboss's light and shade over all. Where each
 * shows is `style/effects.ts`; here they get their color and are stacked,
 * each with its own blend. A Fill under 100 fades the content but not its
 * effects (Photoshop's Fill opacity): what is under it (an outer glow, an
 * outside stroke, a knocked-out drop shadow) stays outside it. Only the box around what is drawn, grown by the
 * style's reach, is read.
 */

type Window = { x: number; y: number; width: number; height: number };

function rgb(color: string): [number, number, number] {
  const n = Number.parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `mask` in `color` on a canvas of its own. */
function colored(mask: Alpha, color: string): OffscreenCanvas {
  const [canvas, context] = createCanvas(mask.width, mask.height);
  const image = context.createImageData(mask.width, mask.height);
  const [r, g, b] = rgb(color);
  for (let i = 0; i < mask.data.length; i++) {
    const at = i * 4;
    image.data[at] = r;
    image.data[at + 1] = g;
    image.data[at + 2] = b;
    image.data[at + 3] = mask.data[i];
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

type Paint = string | CanvasGradient | CanvasPattern;

/** `mask` painted with `paint`: a color, or a gradient or pattern across it. */
function painted(mask: Alpha, paint: Paint): OffscreenCanvas {
  if (typeof paint === 'string') return colored(mask, paint);
  const [canvas, context] = createCanvas(mask.width, mask.height);
  context.fillStyle = paint;
  context.fillRect(0, 0, mask.width, mask.height);
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(colored(mask, '#000000'), 0, 0);
  return canvas;
}

function draw(
  context: OffscreenCanvasRenderingContext2D,
  source: OffscreenCanvas,
  opacity: number,
  operation: GlobalCompositeOperation,
) {
  context.globalAlpha = opacity / 100;
  context.globalCompositeOperation = operation;
  context.drawImage(source, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

const blendOp = (blend: string) => blend as GlobalCompositeOperation;

/** A gradient overlay's paint over `box` (what is drawn, in the canvas's pixels). */
function gradientPaint(
  context: OffscreenCanvasRenderingContext2D,
  box: Window,
  gradient: GradientStyle,
): CanvasGradient | CanvasPattern {
  const along = styleStops(gradient);
  const colors = gradient.reverse
    ? along.map((stop) => ({ ...stop, at: 1 - stop.at })).reverse()
    : along;
  const field = styleGradientField(box, gradient);
  const { cx, cy, length } = field;
  const dx = Math.cos(field.direction) * length;
  const dy = Math.sin(field.direction) * length;
  if (
    gradient.noise ||
    gradient.style === 'angle' ||
    gradient.style === 'diamond'
  ) {
    // Drawn once over the canvas, from the box's middle: a noise
    // gradient's ramp in every style, angle and diamond in its colors.
    const { width, height } = context.canvas;
    let canvas: OffscreenCanvas;
    if (gradient.noise) {
      const ramp = noiseRamp(gradient.noise);
      canvas = rampCanvas(
        width,
        height,
        field,
        gradient.reverse ? reversedRamp(ramp) : ramp,
      );
    } else canvas = fieldCanvas(width, height, field, colors);
    const pattern = context.createPattern(canvas, 'no-repeat');
    if (pattern) return pattern;
  }
  if (gradient.style === 'radial') {
    return withStops(
      context.createRadialGradient(cx, cy, 0, cx, cy, length),
      colors,
    );
  }
  const paint = context.createLinearGradient(
    cx - dx,
    cy - dy,
    cx + dx,
    cy + dy,
  );
  if (gradient.style === 'reflected') {
    // Its start in the middle, its end at both ends.
    return withStops(paint, [
      ...colors.map((stop) => ({ at: 0.5 - stop.at / 2, color: stop.color })),
      ...colors.map((stop) => ({ at: 0.5 + stop.at / 2, color: stop.color })),
    ]);
  }
  return withStops(paint, colors);
}

/** A ramp's 256 colors end to start. */
function reversedRamp(ramp: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(ramp.length);
  for (let i = 0; i < 256; i++)
    out.set(ramp.subarray(i * 4, i * 4 + 4), (255 - i) * 4);
  return out;
}

type OverlayPaint = {
  color: string | CanvasGradient | CanvasPattern;
  opacity: number;
  blend: string;
};

/** The content with the color overlay on it, in place, its own alpha kept. */
function overlaid(
  content: OffscreenCanvas,
  { color, opacity, blend }: OverlayPaint,
): OffscreenCanvas {
  const context = content.getContext('2d');
  if (!context) return content;
  if (blend === 'source-over') {
    // Painted on, never past what is there.
    context.globalAlpha = opacity / 100;
    context.globalCompositeOperation = 'source-atop';
    context.fillStyle = color;
    context.fillRect(0, 0, content.width, content.height);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
    return content;
  }
  // Blended with the content, then cut back to it.
  const [mixed, mixedContext] = createCanvas(content.width, content.height);
  mixedContext.drawImage(content, 0, 0);
  mixedContext.globalAlpha = opacity / 100;
  mixedContext.globalCompositeOperation = blend as GlobalCompositeOperation;
  mixedContext.fillStyle = color;
  mixedContext.fillRect(0, 0, content.width, content.height);
  mixedContext.globalAlpha = 1;
  mixedContext.globalCompositeOperation = 'destination-in';
  mixedContext.drawImage(content, 0, 0);
  // Back into the content, so it is painted in place.
  context.globalCompositeOperation = 'copy';
  context.drawImage(mixed, 0, 0);
  context.globalCompositeOperation = 'source-over';
  return content;
}

/**
 * `out` (effects drawn over what is under the layer) only where something
 * was drawn (`cover`): what is under it is drawn once, where it was.
 */
function keepCovered(out: OffscreenCanvas, cover: OffscreenCanvas) {
  const context = out.getContext('2d');
  const coverContext = cover.getContext('2d');
  if (!context || !coverContext) return;
  const pixels = context.getImageData(0, 0, out.width, out.height);
  const covered = coverContext.getImageData(0, 0, out.width, out.height).data;
  for (let i = 3; i < covered.length; i += 4) {
    if (covered[i] === 0) pixels.data[i] = 0;
  }
  context.putImageData(pixels, 0, 0);
}

/** One of a style's pictures as it is laid, before the layer's edge cuts it, and where it is on the layer's. */
export type DrawnEffect = {
  part: EffectPart;
  picture: ImageBitmap;
  x: number;
  y: number;
};

/**
 * `buffer` (a layer's content on a clear picture) with `style` drawn from
 * it: new pixels, the buffer closed. As it is when nothing is drawn.
 * Given what is under the layer (`backdrop`, for a layer mixed normally),
 * an effect's blend mixes with it as in Photoshop: the effects are drawn
 * over it, and what they make kept where they are. `tell` hears each
 * effect as it is laid, from the lowest: its picture is the hearer's.
 * `outline`, for shapes whose fill is seen through: the same shapes solid,
 * which a stroke goes round as in Photoshop (left to the caller).
 * `pictures`: those its patterns repeat (`stylePictureIds`), by id.
 */
export function styled(
  buffer: ImageBitmap,
  style: LayerStyle,
  backdrop: ImageBitmap | null = null,
  tell?: (drawn: DrawnEffect) => void,
  outline: ImageBitmap | null = null,
  pictures?: ReadonlyMap<string, ImageBitmap>,
): ImageBitmap {
  const { width, height } = buffer;
  const pixelsOf = (bitmap: ImageBitmap) => {
    const [, context] = createCanvas(width, height);
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, width, height).data;
  };
  const data = pixelsOf(buffer);
  const solid = outline && pixelsOf(outline);
  const box = drawnBox(solid ?? data, width, height);
  if (!box) return buffer;
  const unit = Math.min(width, height) / 100;
  const reach = styleReach(style, unit);
  const x = Math.max(0, box.x - reach);
  const y = Math.max(0, box.y - reach);
  const area: Window = {
    x,
    y,
    width: Math.min(width, box.x + box.width + reach) - x,
    height: Math.min(height, box.y + box.height + reach) - y,
  };

  const [content, contentContext] = createCanvas(area.width, area.height);
  contentContext.drawImage(buffer, -area.x, -area.y);
  const alphaIn = (pixels: Uint8ClampedArray): Alpha => {
    const alpha = new Uint8ClampedArray(area.width * area.height);
    for (let row = 0; row < area.height; row++) {
      for (let column = 0; column < area.width; column++) {
        alpha[row * area.width + column] =
          pixels[((area.y + row) * width + area.x + column) * 4 + 3];
      }
    }
    return { data: alpha, width: area.width, height: area.height };
  };
  const alpha = alphaIn(data);
  const round = solid && alphaIn(solid);

  const [out, outContext] = createCanvas(area.width, area.height);
  // Over what is under the layer, when an effect mixes with it; `cover`
  // keeps where anything is drawn.
  const under = backdrop && blendsUnder(style) ? backdrop : null;
  const [cover, coverContext] = under
    ? createCanvas(area.width, area.height)
    : [null, null];
  if (under) outContext.drawImage(under, -area.x, -area.y);
  /** Tells of an effect's picture: a copy, as what is drawn goes on. */
  const told = (part: EffectPart, source: OffscreenCanvas) => {
    if (!tell) return;
    const [copy, copyContext] = createCanvas(area.width, area.height);
    copyContext.drawImage(source, 0, 0);
    const picture = copy.transferToImageBitmap();
    tell({ part, picture, x: area.x, y: area.y });
  };
  const put = (
    source: OffscreenCanvas,
    opacity: number,
    blend: string,
    as?: Pick<EffectPart, 'effect' | 'part' | 'place'>,
  ) => {
    if (as) told({ ...as, opacity, blend }, source);
    draw(outContext, source, opacity, blendOp(blend));
    if (coverContext) draw(coverContext, source, 100, 'source-over');
  };
  const { outerGlow, innerGlow } = style;
  /** An effect's mask with its noise, specked where it is in the picture. */
  const specks = (mask: Alpha, noise = 0) =>
    speckled(mask, noise, area.x, area.y);
  /** A glow of `mask`: in its color, or its gradient out from the edge; specked by its noise. */
  const glowing = (mask: Alpha, glow: GlowStyle) => {
    if (!glow.gradient) return colored(specks(mask, glow.noise), glow.color);
    const pixels = glowPixels(
      mask,
      rampOf(glow.gradient),
      glow.jitter ?? 0,
      area.x,
      area.y,
    );
    if (glow.noise) {
      const shown = new Uint8ClampedArray(mask.data.length);
      for (let p = 0; p < shown.length; p++) shown[p] = pixels[p * 4 + 3];
      const kept = specks({ ...mask, data: shown }, glow.noise).data;
      for (let p = 0; p < kept.length; p++) pixels[p * 4 + 3] = kept[p];
    }
    const [canvas, context] = createCanvas(mask.width, mask.height);
    const image = context.createImageData(mask.width, mask.height);
    image.data.set(pixels);
    context.putImageData(image, 0, 0);
    return canvas;
  };
  const fill = style.fill ?? 100;
  // What the layer draws, unfaded: where effects inside it may show when
  // its Fill fades the content, and what knocks out its drop shadow.
  const shape = fill < 100 || round ? colored(alpha, '#000000') : null;
  // From the lowest up, as they are drawn; the first listed is the upper.
  const strokes = upwards(style.stroke).map((stroke) => ({
    stroke,
    ...(round
      ? outlinedMasks(round, stroke.width, stroke.position, unit)
      : strokeMasks(alpha, stroke.width, stroke.position, unit)),
  }));
  // Under the content. As in Photoshop, an outside stroke is part of the
  // shape that casts the shadow and the glow (a sticker's border does).
  const caster = covered(
    alpha,
    round ? [{ outside: alpha }, ...strokes] : strokes,
  );
  /** `source` with none of it where the layer draws (it would show through a faded content). */
  const outside = (source: OffscreenCanvas) => {
    const context = shape && source.getContext('2d');
    if (shape && context) draw(context, shape, 100, 'destination-out');
    return source;
  };
  for (const dropShadow of upwards(style.dropShadow)) {
    const shadow = colored(
      specks(dropShadowMask(caster, dropShadow, unit), dropShadow.noise),
      dropShadow.color,
    );
    put(
      dropShadow.knockout === false ? shadow : outside(shadow),
      dropShadow.opacity,
      dropShadow.blend,
      { effect: 'styleShadow', place: 'under' },
    );
  }
  if (outerGlow) {
    put(
      outside(glowing(outerGlowMask(caster, outerGlow, unit), outerGlow)),
      outerGlow.opacity,
      outerGlow.blend,
      { effect: 'styleGlow', place: 'under' },
    );
  }
  /** An effect's pattern; null for a picture that isn't there. */
  const patternOf = (
    context: OffscreenCanvasRenderingContext2D,
    look: PatternLook,
    color: string,
  ) => {
    const tile =
      look.pattern === 'image'
        ? pictures?.get(look.image ?? '')
        : builtInTile(
            look.pattern,
            patternSide(look, unit),
            color,
            look.background,
          );
    return tile
      ? patternPaint(context, tile, patternLay(look, unit, area, tile))
      : null;
  };
  // A stroke's color, or its gradient across what is drawn, or its pattern
  // from the picture's corner.
  const paintOfStroke = (stroke: StrokeStyle): Paint => {
    if (stroke.gradient) {
      return gradientPaint(
        outContext,
        strokeBox(
          { ...box, x: box.x - area.x, y: box.y - area.y },
          stroke,
          unit,
        ),
        {
          scale: 100,
          reverse: false,
          ...stroke.gradient,
          opacity: 100,
          blend: 'source-over',
        },
      );
    }
    return (
      (stroke.pattern && patternOf(outContext, stroke.pattern, stroke.color)) ??
      stroke.color
    );
  };
  for (const { stroke, outside: ring } of strokes) {
    if (ring) {
      put(
        round
          ? painted(ring, paintOfStroke(stroke))
          : outside(painted(ring, paintOfStroke(stroke))),
        stroke.opacity,
        stroke.blend,
        { effect: 'styleStroke', place: 'under' },
      );
    }
  }
  // On the content, inside its edges: on the content itself, or, when its
  // Fill fades it, over it (and what shows through it) at full strength.
  const faceContext = shape ? outContext : contentContext;
  if (shape) put(content, fill, 'source-over');
  /** An effect inside the shape: on the content (normal), or blended, kept to the shape. */
  const inside = (
    as: Pick<EffectPart, 'effect' | 'part'>,
    mask: Alpha,
    color: Paint | ((mask: Alpha) => OffscreenCanvas),
    opacity: number,
    blend: string,
  ) => {
    const paint = (each: Alpha) =>
      typeof color === 'function' ? color(each) : painted(each, color);
    const on = { ...as, place: 'on' as const };
    if (!shape && blend === 'source-over') {
      const shown = paint(mask);
      told({ ...on, opacity, blend, inside: true }, shown);
      draw(faceContext, shown, opacity, 'source-atop');
      return;
    }
    const shown = paint(within(mask, alpha));
    if (shape) put(shown, opacity, blend, on);
    else {
      told({ ...on, opacity, blend }, shown);
      draw(faceContext, shown, opacity, blendOp(blend));
    }
  };
  /** An overlay's paint over the shape. */
  const overlay = (effect: EffectPart['effect'], paint: OverlayPaint) => {
    const as = { effect, place: 'on' } as const;
    const { opacity, blend } = paint;
    const [painted, paintedContext] = createCanvas(area.width, area.height);
    paintedContext.fillStyle = paint.color;
    if (shape || tell) paintedContext.fillRect(0, 0, area.width, area.height);
    if (!shape) {
      told({ ...as, opacity, blend, inside: true }, painted);
      overlaid(content, paint);
      return;
    }
    draw(paintedContext, shape, 100, 'destination-in');
    put(painted, opacity, blend, as);
  };
  if (style.patternOverlay) {
    const { patternOverlay } = style;
    const paint = patternOf(faceContext, patternOverlay, patternOverlay.color);
    if (paint) overlay('stylePattern', { ...patternOverlay, color: paint });
  }
  for (const gradientOverlay of upwards(style.gradientOverlay)) {
    overlay('styleGradient', {
      ...gradientOverlay,
      color: gradientPaint(
        faceContext,
        { ...box, x: box.x - area.x, y: box.y - area.y },
        gradientOverlay,
      ),
    });
  }
  for (const colorOverlay of upwards(style.colorOverlay)) {
    overlay('styleOverlay', colorOverlay);
  }
  if (style.satin) {
    const { satin } = style;
    // Its mask is inside the shape already.
    const sheen = colored(satinMask(alpha, satin, unit), satin.color);
    const { opacity, blend } = satin;
    const as = { effect: 'styleSatin', place: 'on' } as const;
    if (shape) put(sheen, opacity, blend, as);
    else {
      const isNormal = blend === 'source-over';
      told({ ...as, opacity, blend, ...(isNormal && { inside: true }) }, sheen);
      draw(
        faceContext,
        sheen,
        opacity,
        isNormal ? 'source-atop' : blendOp(blend),
      );
    }
  }
  if (innerGlow) {
    inside(
      { effect: 'styleInnerGlow' },
      innerGlowMask(alpha, innerGlow, unit),
      (mask) => glowing(mask, innerGlow),
      innerGlow.opacity,
      innerGlow.blend,
    );
  }
  for (const innerShadow of upwards(style.innerShadow)) {
    inside(
      { effect: 'styleInnerShadow' },
      specks(innerShadowMask(alpha, innerShadow, unit), innerShadow.noise),
      innerShadow.color,
      innerShadow.opacity,
      innerShadow.blend,
    );
  }
  for (const { stroke, inside: rim } of strokes) {
    if (!rim) continue;
    if (round) {
      put(painted(rim, paintOfStroke(stroke)), stroke.opacity, stroke.blend, {
        effect: 'styleStroke',
        part: 'inside',
        place: 'on',
      });
      continue;
    }
    inside(
      { effect: 'styleStroke', part: 'inside' },
      rim,
      paintOfStroke(stroke),
      stroke.opacity,
      stroke.blend,
    );
  }
  if (!shape) put(content, 100, 'source-over');
  // The bevel's light and shade over everything, inside or out as its kind says.
  if (style.bevel) {
    const { bevel } = style;
    const { highlight, shadow } = bevelMasks(alpha, bevel, unit);
    put(
      colored(highlight, bevel.highlightColor),
      bevel.highlightOpacity,
      bevel.highlightBlend,
      { effect: 'styleBevel', part: 'light', place: 'over' },
    );
    put(
      colored(shadow, bevel.shadowColor),
      bevel.shadowOpacity,
      bevel.shadowBlend,
      { effect: 'styleBevel', part: 'shade', place: 'over' },
    );
  }
  if (cover) keepCovered(out, cover);

  const [result, resultContext] = createCanvas(width, height);
  resultContext.drawImage(out, area.x, area.y);
  letGoOf(buffer);
  return result.transferToImageBitmap();
}
