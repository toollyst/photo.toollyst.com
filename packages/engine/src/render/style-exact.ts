import { blendColors } from '../core/color/blend-modes';
import { fieldAt, type GradientField } from '../core/paint/gradient-field';
import { noiseRamp } from '../core/paint/noise-gradient';
import {
  type GradientStop,
  paintAt,
  paintStopValues,
} from '../core/paint/paint-geometry';
import { patternTile } from '../core/paint/pattern';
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
  patternPlace,
  patternSide,
  styleGradientField,
  styleStops,
} from '../style/paint';
import { drawnBox } from './screen/drawn';

/*
 * A layer's style worked out exactly, in floats on the CPU: the same
 * effects (`style/effects.ts`, `style/bevel.ts` on floats) stacked in the
 * same order by the same rules as `render/style.ts`, nothing rounded. What
 * the GPU's `styledPicture` should give, and what the 8-bit engine's
 * rounding is measured from (`bench.ts`). Plain arithmetic, slow.
 */

/** Straight RGBA, 0–1, row by row. */
export type Surface = { data: Float32Array; width: number; height: number };

type Mask = Alpha<Float32Array>;

const blank = (width: number, height: number): Surface => ({
  data: new Float32Array(width * height * 4),
  width,
  height,
});

const rgbOf = (color: string): [number, number, number] => {
  const n = Number.parseInt(color.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * `layer` over `below` at `opacity` (0–100) with the blend `mode`, as the
 * compositing spec has it (the canvas's source-over with its blends),
 * past 0–1 by `blendColors`'s rule (`clipped`, the 8-bit one): a new
 * surface.
 */
export function over(
  below: Surface,
  layer: Surface,
  opacity: number,
  mode: string,
  clipped = false,
): Surface {
  const out = blank(below.width, below.height);
  const b = below.data;
  const s = layer.data;
  const k = opacity / 100;
  for (let i = 0; i < b.length; i += 4) {
    const sa = s[i + 3] * k;
    const ba = b[i + 3];
    const mixed = blendColors(
      mode,
      [b[i], b[i + 1], b[i + 2]],
      [s[i], s[i + 1], s[i + 2]],
      clipped,
    );
    const a = sa + ba * (1 - sa);
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++) {
      const cs = (1 - ba) * s[i + c] + ba * mixed[c];
      out.data[i + c] = (sa * cs + ba * b[i + c] * (1 - sa)) / a;
    }
    out.data[i + 3] = a;
  }
  return out;
}

type Op = 'source-atop' | 'destination-in' | 'destination-out';

/** A canvas's other Porter–Duff operations, `source` at `opacity`. */
function composite(
  dest: Surface,
  source: Surface,
  op: Op,
  opacity = 100,
): Surface {
  const out = blank(dest.width, dest.height);
  const d = dest.data;
  const s = source.data;
  for (let i = 0; i < d.length; i += 4) {
    const sa = (s[i + 3] * opacity) / 100;
    const da = d[i + 3];
    if (op === 'source-atop') {
      if (da <= 0) continue;
      for (let c = 0; c < 3; c++) {
        out.data[i + c] = s[i + c] * sa + d[i + c] * (1 - sa);
      }
      out.data[i + 3] = da;
      continue;
    }
    const a = da * (op === 'destination-in' ? sa : 1 - sa);
    if (a <= 0) continue;
    out.data.set([d[i], d[i + 1], d[i + 2], a], i);
  }
  return out;
}

/** A paint over the window: a color, or a surface (a gradient or a pattern). */
type Paint = string | Surface;

function colored(mask: Mask, color: string): Surface {
  const out = blank(mask.width, mask.height);
  const [r, g, b] = rgbOf(color);
  for (let p = 0; p < mask.data.length; p++) {
    out.data.set([r, g, b, mask.data[p] / 255], p * 4);
  }
  return out;
}

function painted(mask: Mask, paint: Paint): Surface {
  if (typeof paint === 'string') return colored(mask, paint);
  const out = blank(mask.width, mask.height);
  for (let p = 0; p < mask.data.length; p++) {
    const at = p * 4;
    out.data.set(
      [
        paint.data[at],
        paint.data[at + 1],
        paint.data[at + 2],
        (paint.data[at + 3] * mask.data[p]) / 255,
      ],
      at,
    );
  }
  return out;
}

function fillOf(paint: Paint, width: number, height: number): Surface {
  if (typeof paint !== 'string') return paint;
  const out = blank(width, height);
  const [r, g, b] = rgbOf(paint);
  for (let i = 0; i < out.data.length; i += 4) out.data.set([r, g, b, 1], i);
  return out;
}

/**
 * A gradient over `field` on a `width` × `height` surface, each pixel
 * center's place along it (`fieldAt`): its stops' colors mixed straight
 * (`paintAt`), or a noise gradient's 256 colors (`ramp`) read between
 * them; `reverse` runs it end to start. What the GPU's `gradientPicture`
 * gives.
 */
export function exactGradient(
  width: number,
  height: number,
  field: GradientField,
  colors: { stops: readonly GradientStop[] } | { ramp: Uint8ClampedArray },
  reverse = false,
): Surface {
  const ramp = 'ramp' in colors ? colors.ramp : null;
  const stops = paintStopValues('stops' in colors ? colors.stops : []);
  const out = blank(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let t = fieldAt(field, x + 0.5, y + 0.5);
      if (reverse) t = 1 - t;
      const at = (y * width + x) * 4;
      if (!ramp) {
        out.data.set(paintAt(stops, t), at);
        continue;
      }
      // A noise gradient's 256 colors, read between them.
      const place = t * 255;
      const i = Math.min(254, Math.floor(place));
      const f = place - i;
      for (let c = 0; c < 4; c++) {
        const a = ramp[i * 4 + c];
        out.data[at + c] = (a + (ramp[(i + 1) * 4 + c] - a) * f) / 255;
      }
    }
  }
  return out;
}

/** A gradient over a `width` × `height` window across `box`. */
function gradientPaint(
  width: number,
  height: number,
  box: { x: number; y: number; width: number; height: number },
  gradient: Omit<GradientStyle, 'opacity' | 'blend'>,
): Surface {
  return exactGradient(
    width,
    height,
    styleGradientField(box, gradient),
    gradient.noise
      ? { ramp: noiseRamp(gradient.noise) }
      : {
          stops: styleStops(gradient),
        },
    gradient.reverse,
  );
}

/**
 * `tile` (straight RGBA, 0–255 or 0–1 as `range` says) repeated over a
 * `width` × `height` surface, each pixel center read from its `place` on
 * the tile (`patternPlace`) between texels, mixed by how much shows: what
 * the GPU's `patternPicture` gives.
 */
export function exactPattern(
  width: number,
  height: number,
  tile: { width: number; height: number; data: ArrayLike<number> },
  place: { a: number; b: number; c: number; d: number; e: number; f: number },
  range = 255,
): Surface {
  const { a, b, c, d, e, f } = place;
  const texel = (i: number, j: number) => {
    const x = ((i % tile.width) + tile.width) % tile.width;
    const y = ((j % tile.height) + tile.height) % tile.height;
    const at = (y * tile.width + x) * 4;
    const alpha = tile.data[at + 3] / range;
    return [
      (tile.data[at] / range) * alpha,
      (tile.data[at + 1] / range) * alpha,
      (tile.data[at + 2] / range) * alpha,
      alpha,
    ];
  };
  const out = blank(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = a * (x + 0.5) + c * (y + 0.5) + e - 0.5;
      const v = b * (x + 0.5) + d * (y + 0.5) + f - 0.5;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const fu = u - i;
      const fv = v - j;
      const t00 = texel(i, j);
      const t10 = texel(i + 1, j);
      const t01 = texel(i, j + 1);
      const t11 = texel(i + 1, j + 1);
      const mixed = t00.map((_, k) => {
        const top = t00[k] + (t10[k] - t00[k]) * fu;
        const bottom = t01[k] + (t11[k] - t01[k]) * fu;
        return top + (bottom - top) * fv;
      });
      if (mixed[3] <= 0) continue;
      out.data.set(
        [
          mixed[0] / mixed[3],
          mixed[1] / mixed[3],
          mixed[2] / mixed[3],
          mixed[3],
        ],
        (y * width + x) * 4,
      );
    }
  }
  return out;
}

/** An effect's pattern over a window, its tile mixed between texels by how much shows; null for a picture that isn't there. */
function patternPaint(
  area: { x: number; y: number; width: number; height: number },
  look: PatternLook,
  color: string,
  unit: number,
  pictures?: ReadonlyMap<string, Surface>,
): Surface | null {
  const isPicture = look.pattern === 'image';
  const tile =
    look.pattern === 'image'
      ? pictures?.get(look.image ?? '')
      : patternTile(
          look.pattern,
          patternSide(look, unit),
          color,
          look.background,
        );
  if (!tile) return null;
  const { side, angle, origin } = patternLay(look, unit, area, tile);
  return exactPattern(
    area.width,
    area.height,
    tile,
    patternPlace(side, angle, origin, tile.width),
    isPicture ? 1 : 255,
  );
}

/** The part of `surface` in `area`, or `surface` put in a bigger clear one at (`x`, `y`). */
function windowOf(
  surface: Surface,
  x: number,
  y: number,
  width: number,
  height: number,
): Surface {
  const out = blank(width, height);
  for (let row = 0; row < height; row++) {
    const from = row + y;
    if (from < 0 || from >= surface.height) continue;
    for (let column = 0; column < width; column++) {
      const across = column + x;
      if (across < 0 || across >= surface.width) continue;
      const at = (from * surface.width + across) * 4;
      out.data.set(
        surface.data.subarray(at, at + 4),
        (row * width + column) * 4,
      );
    }
  }
  return out;
}

/**
 * `drawn` (a layer's content on a clear picture) with `style` drawn from
 * it, exactly: `render/style.ts`'s `styled` in floats. As it is when
 * nothing is drawn.
 */
export function exactStyled(
  drawn: Surface,
  style: LayerStyle,
  backdrop: Surface | null = null,
  outline: Surface | null = null,
  pictures?: ReadonlyMap<string, Surface>,
): Surface {
  const { width, height } = drawn;
  const box = drawnBox((outline ?? drawn).data, width, height);
  if (!box) return drawn;
  const unit = Math.min(width, height) / 100;
  const reach = styleReach(style, unit);
  const x = Math.max(0, box.x - reach);
  const y = Math.max(0, box.y - reach);
  const area = {
    x,
    y,
    width: Math.min(width, box.x + box.width + reach) - x,
    height: Math.min(height, box.y + box.height + reach) - y,
  };
  const inArea = { ...box, x: box.x - area.x, y: box.y - area.y };
  let content = windowOf(drawn, area.x, area.y, area.width, area.height);
  const alphaOf = (surface: Surface): Mask => {
    const data = new Float32Array(area.width * area.height);
    for (let p = 0; p < data.length; p++) {
      data[p] = surface.data[p * 4 + 3] * 255;
    }
    return { data, width: area.width, height: area.height };
  };
  const alpha = alphaOf(content);
  const round =
    outline &&
    alphaOf(windowOf(outline, area.x, area.y, area.width, area.height));
  const under = backdrop && blendsUnder(style) ? backdrop : null;
  let out = under
    ? windowOf(under, area.x, area.y, area.width, area.height)
    : blank(area.width, area.height);
  let cover = under ? blank(area.width, area.height) : null;
  const put = (source: Surface, opacity: number, mode: string) => {
    out = over(out, source, opacity, mode);
    if (cover) cover = over(cover, source, 100, 'source-over');
  };
  const { outerGlow, innerGlow } = style;
  const specks = (mask: Mask, noise = 0) =>
    speckled(mask, noise, area.x, area.y);
  const glowing = (mask: Mask, glow: GlowStyle): Surface => {
    if (!glow.gradient) return colored(specks(mask, glow.noise), glow.color);
    const stops = paintStopValues(glow.gradient);
    const pixels = glowPixels(
      mask,
      (t) => paintAt(stops, t).map((v) => v * 255) as never,
      glow.jitter ?? 0,
      area.x,
      area.y,
    );
    if (glow.noise) {
      const shown = new Float32Array(mask.data.length);
      for (let p = 0; p < shown.length; p++) shown[p] = pixels[p * 4 + 3];
      const kept = specks({ ...mask, data: shown }, glow.noise).data;
      for (let p = 0; p < kept.length; p++) pixels[p * 4 + 3] = kept[p];
    }
    return {
      data: pixels.map((v) => v / 255),
      width: mask.width,
      height: mask.height,
    };
  };
  const fill = style.fill ?? 100;
  const shape = fill < 100 || round ? colored(alpha, '#000000') : null;
  // From the lowest up, as they are drawn; the first listed is the upper.
  const strokes = upwards(style.stroke).map((stroke) => ({
    stroke,
    ...(round
      ? outlinedMasks(round, stroke.width, stroke.position, unit)
      : strokeMasks(alpha, stroke.width, stroke.position, unit)),
  }));
  const caster = covered(
    alpha,
    round ? [{ outside: alpha }, ...strokes] : strokes,
  );
  const outside = (source: Surface) =>
    shape ? composite(source, shape, 'destination-out') : source;
  for (const dropShadow of upwards(style.dropShadow)) {
    const shadow = colored(
      specks(dropShadowMask(caster, dropShadow, unit), dropShadow.noise),
      dropShadow.color,
    );
    put(
      dropShadow.knockout === false ? shadow : outside(shadow),
      dropShadow.opacity,
      dropShadow.blend,
    );
  }
  if (outerGlow) {
    put(
      outside(glowing(outerGlowMask(caster, outerGlow, unit), outerGlow)),
      outerGlow.opacity,
      outerGlow.blend,
    );
  }
  const patternOf = (look: PatternLook, color: string) =>
    patternPaint(area, look, color, unit, pictures);
  const paintOfStroke = (stroke: StrokeStyle): Paint => {
    if (stroke.gradient) {
      return gradientPaint(
        area.width,
        area.height,
        strokeBox(inArea, stroke, unit),
        {
          scale: 100,
          reverse: false,
          ...stroke.gradient,
        },
      );
    }
    return (
      (stroke.pattern && patternOf(stroke.pattern, stroke.color)) ??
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
      );
    }
  }
  if (shape) put(content, fill, 'source-over');
  const inside = (
    mask: Mask,
    paint: Paint | ((mask: Mask) => Surface),
    opacity: number,
    mode: string,
  ) => {
    const paintOf = (each: Mask) =>
      typeof paint === 'function' ? paint(each) : painted(each, paint);
    if (!shape && mode === 'source-over') {
      content = composite(content, paintOf(mask), 'source-atop', opacity);
    } else if (shape) {
      put(paintOf(within(mask, alpha)), opacity, mode);
    } else {
      content = over(content, paintOf(within(mask, alpha)), opacity, mode);
    }
  };
  const overlay = (paint: Paint, opacity: number, mode: string) => {
    const filled = fillOf(paint, area.width, area.height);
    if (shape) put(composite(filled, shape, 'destination-in'), opacity, mode);
    else if (mode === 'source-over') {
      content = composite(content, filled, 'source-atop', opacity);
    } else {
      content = composite(
        over(content, filled, opacity, mode),
        content,
        'destination-in',
      );
    }
  };
  if (style.patternOverlay) {
    const { patternOverlay } = style;
    const paint = patternOf(patternOverlay, patternOverlay.color);
    if (paint) overlay(paint, patternOverlay.opacity, patternOverlay.blend);
  }
  for (const gradientOverlay of upwards(style.gradientOverlay)) {
    overlay(
      gradientPaint(area.width, area.height, inArea, gradientOverlay),
      gradientOverlay.opacity,
      gradientOverlay.blend,
    );
  }
  for (const colorOverlay of upwards(style.colorOverlay)) {
    overlay(colorOverlay.color, colorOverlay.opacity, colorOverlay.blend);
  }
  if (style.satin) {
    const { satin } = style;
    const sheen = colored(satinMask(alpha, satin, unit), satin.color);
    if (shape) put(sheen, satin.opacity, satin.blend);
    else if (satin.blend === 'source-over') {
      content = composite(content, sheen, 'source-atop', satin.opacity);
    } else content = over(content, sheen, satin.opacity, satin.blend);
  }
  if (innerGlow) {
    inside(
      innerGlowMask(alpha, innerGlow, unit),
      (mask) => glowing(mask, innerGlow),
      innerGlow.opacity,
      innerGlow.blend,
    );
  }
  for (const innerShadow of upwards(style.innerShadow)) {
    inside(
      specks(innerShadowMask(alpha, innerShadow, unit), innerShadow.noise),
      innerShadow.color,
      innerShadow.opacity,
      innerShadow.blend,
    );
  }
  for (const { stroke, inside: rim } of strokes) {
    if (!rim) continue;
    const paint = paintOfStroke(stroke);
    if (round) put(painted(rim, paint), stroke.opacity, stroke.blend);
    else inside(rim, paint, stroke.opacity, stroke.blend);
  }
  if (!shape) put(content, 100, 'source-over');
  if (style.bevel) {
    const { bevel } = style;
    const { highlight, shadow } = bevelMasks(alpha, bevel, unit);
    put(
      colored(highlight, bevel.highlightColor),
      bevel.highlightOpacity,
      bevel.highlightBlend,
    );
    put(
      colored(shadow, bevel.shadowColor),
      bevel.shadowOpacity,
      bevel.shadowBlend,
    );
  }
  if (cover) {
    for (let i = 3; i < cover.data.length; i += 4) {
      if (cover.data[i] <= 0) out.data[i] = 0;
    }
  }
  return windowOf(out, -area.x, -area.y, width, height);
}
