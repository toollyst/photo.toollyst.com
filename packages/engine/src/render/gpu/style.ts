import { type NoiseGradient, noiseRamp } from '../../core/noise-gradient';
import { type GradientStop, paintStopValues } from '../../core/paint-geometry';
import { type PatternName, patternTile } from '../../core/pattern';
import type { GlowStyle, GradientStyle, LayerStyle } from '../../layers/style';
import { blendsUnder, styleReach } from '../../style/effects';
import { patternPlace, styleGradientField } from '../../style/paint';
import { blendPictures } from './blend';
import { drawnBoxOf } from './bounds';
import { compositePictures } from './composite';
import { type GatherPass, runGatherPass, windowOf } from './gather';
import { type PixelPass, runPixelPass } from './pass';
import {
  closePicture,
  type Picture,
  type PictureBox,
  pictureOfFloats,
} from './picture';
import { styleMasks, WGSL_PAINT_AT } from './style-masks';

/*
 * Worker only. A layer's style on the GPU (`render/style.ts` draws it in 8
 * bits): the same effects, stacked in the same order by the same rules,
 * in floats. Under the content the drop shadow, the outer glow and an
 * outside stroke; on it the pattern, gradient and color overlays, satin,
 * the inner glow, the inner shadow and an inside stroke, never past its
 * edges; bevel & emboss's light and shade over all. A Fill under 100 fades
 * the content, not its effects. Each effect mixes with its own blend and
 * opacity; given what is under the layer, blends mix with it, kept where
 * the effects are. Only the box around what is drawn, grown by the style's
 * reach, is worked on. Sizes are % of the picture's shorter side, so a
 * preview's smaller picture gets smaller effects (`context.scale` needs no
 * more).
 */

const rgbOf = (color: string) => {
  const n = Number.parseInt(color.slice(1), 16);
  return {
    r: ((n >> 16) & 255) / 255,
    g: ((n >> 8) & 255) / 255,
    b: (n & 255) / 255,
  };
};

const CLEAR: GatherPass = {
  name: 'style clear',
  inputs: 0,
  values: [],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f { return vec4f(0.0); }
`,
};

const SOLID: GatherPass = {
  name: 'style solid',
  inputs: 0,
  values: ['r', 'g', 'b'],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f { return vec4f(values.r, values.g, values.b, 1.0); }
`,
};

/** A mask (alpha, or the red or green of a bevel's light: `channel` 3, 0 or 1) in a color. */
const COLORED: PixelPass = {
  name: 'style colored',
  values: ['r', 'g', 'b', 'channel'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let channel = u32(values.channel);
  let a = select(select(color.a, color.g, channel == 1u), color.r, channel == 0u);
  return vec4f(values.r, values.g, values.b, a);
}
`,
};

/** A paint (input 0) where a mask (input 1) is. */
const PAINTED: GatherPass = {
  name: 'style painted',
  inputs: 2,
  values: [],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let paint = load0(p);
  return vec4f(paint.rgb, paint.a * load1(p).a);
}
`,
};

/**
 * A gradient over the picture, sampled at pixel centers as `fieldAt` places
 * them (`shape`: 0 linear, 1 radial, 2 reflected, 3 angle, 4 diamond): its
 * colors from `count` stops in `table`, or a noise gradient's 256 (`ramp`),
 * read between them.
 */
const GRADIENT: GatherPass = {
  name: 'style gradient',
  inputs: 0,
  values: [
    'shape',
    'cx',
    'cy',
    'cos',
    'sin',
    'direction',
    'length',
    'reverse',
    'count',
    'ramp',
  ],
  table: true,
  code: /* wgsl */ `
${WGSL_PAINT_AT}
const TWO_PI = 6.283185307179586;
fn along(x: f32, y: f32) -> f32 {
  let dx = x - values.cx;
  let dy = y - values.cy;
  let shape = u32(values.shape);
  if (shape == 3u) {
    let turn = atan2(dy, dx) - values.direction;
    return ((turn % TWO_PI) + TWO_PI) % TWO_PI / TWO_PI;
  }
  let on = dx * values.cos + dy * values.sin;
  let length = max(1e-6, values.length);
  if (shape == 1u) { return min(1.0, sqrt(dx * dx + dy * dy) / length); }
  if (shape == 0u) { return clamp((on / length + 1.0) / 2.0, 0.0, 1.0); }
  if (shape == 2u) { return min(1.0, abs(on) / length); }
  let across = -dx * values.sin + dy * values.cos;
  return min(1.0, (abs(on) + abs(across)) / length);
}
fn pixel(p: vec2i) -> vec4f {
  var t = along(f32(p.x) + 0.5, f32(p.y) + 0.5);
  if (values.reverse > 0.5) { t = 1.0 - t; }
  if (values.ramp < 0.5) { return paint_at(t, 0u, u32(values.count)); }
  let at = t * 255.0;
  let i = u32(min(254.0, floor(at)));
  let f = at - f32(i);
  let a = vec4f(table[i * 4u], table[i * 4u + 1u], table[i * 4u + 2u], table[i * 4u + 3u]);
  let j = i + 1u;
  let b = vec4f(table[j * 4u], table[j * 4u + 1u], table[j * 4u + 2u], table[j * 4u + 3u]);
  return a + (b - a) * f;
}
`,
};

/**
 * A tile (input 0) repeated over the picture: each pixel center's place on
 * it (`a`…`f`, `patternPlace`), its four nearest texels mixed by how much
 * shows (as a canvas pattern is filtered).
 */
const PATTERN: GatherPass = {
  name: 'style pattern',
  inputs: 1,
  values: ['a', 'b', 'c', 'd', 'e', 'f'],
  code: /* wgsl */ `
fn texel(i: i32, j: i32) -> vec4f {
  let size = vec2i(textureDimensions(input0));
  let c = load0(vec2i(((i % size.x) + size.x) % size.x, ((j % size.y) + size.y) % size.y));
  return vec4f(c.rgb * c.a, c.a);
}
fn pixel(p: vec2i) -> vec4f {
  let x = f32(p.x) + 0.5;
  let y = f32(p.y) + 0.5;
  let u = values.a * x + values.c * y + values.e - 0.5;
  let v = values.b * x + values.d * y + values.f - 0.5;
  let i = floor(u);
  let j = floor(v);
  let fu = u - i;
  let fv = v - j;
  let x0 = i32(i);
  let y0 = i32(j);
  let top = mix(texel(x0, y0), texel(x0 + 1, y0), fu);
  let bottom = mix(texel(x0, y0 + 1), texel(x0 + 1, y0 + 1), fu);
  let c = mix(top, bottom, fv);
  if (c.a <= 0.0) { return vec4f(0.0); }
  return vec4f(c.rgb / c.a, c.a);
}
`,
};

/** Where nothing was drawn (`cover`, input 1, clear) nothing shows. */
const COVERED: GatherPass = {
  name: 'style covered',
  inputs: 2,
  values: [],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  if (load1(p).a <= 0.0) { return vec4f(0.0); }
  return load0(p);
}
`,
};

const SHAPES: readonly GradientStyle['style'][] = [
  'linear',
  'radial',
  'reflected',
  'angle',
  'diamond',
];

type Window = PictureBox;

/** A paint: a color, or a picture over the window (a gradient or a pattern). */
type Paint = string | Picture;

/**
 * `drawn` (a layer's content on a clear picture) with `style` drawn from
 * it, as a new picture; `drawn` itself when nothing is drawn. Given what
 * is under the layer (`backdrop`, for a layer mixed normally), an effect's
 * blend mixes with it as in Photoshop. Both are left to the caller.
 */
export async function styledPicture(
  device: GPUDevice,
  drawn: Picture,
  style: LayerStyle,
  backdrop: Picture | null = null,
): Promise<Picture> {
  const { width, height } = drawn;
  const box = await drawnBoxOf(device, drawn);
  if (!box) return drawn;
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
  const inArea = { ...box, x: box.x - area.x, y: box.y - area.y };

  // Every picture made on the way, let go once nothing needs it.
  const made = new Set<Picture>();
  const keep = (picture: Picture) => {
    made.add(picture);
    return picture;
  };
  /** Lets go of every picture made but `live`. */
  const settle = (...live: (Picture | null | undefined)[]) => {
    for (const picture of made) {
      if (live.includes(picture)) continue;
      closePicture(device, picture);
      made.delete(picture);
    }
  };
  const masks = styleMasks(device, keep);
  const sized = (
    pass: GatherPass,
    values: Record<string, number>,
    table?: Float32Array,
  ) =>
    keep(
      runGatherPass(device, pass, [], area.width, area.height, values, table),
    );
  const colored = (mask: Picture, color: string, channel = 3) =>
    keep(runPixelPass(device, COLORED, mask, { ...rgbOf(color), channel }));
  const painted = (mask: Picture, paint: Paint) =>
    typeof paint === 'string'
      ? colored(mask, paint)
      : keep(
          runGatherPass(
            device,
            PAINTED,
            [paint, mask],
            area.width,
            area.height,
          ),
        );
  const fillOf = (paint: Paint) =>
    typeof paint === 'string' ? sized(SOLID, rgbOf(paint)) : paint;
  const blend = (
    below: Picture,
    layer: Picture,
    opacity: number,
    mode: string,
  ) => keep(blendPictures(device, below, layer, opacity, mode, true));
  const composite = (
    dest: Picture,
    source: Picture,
    op: Parameters<typeof compositePictures>[3],
    opacity = 100,
  ) => keep(compositePictures(device, dest, source, op, opacity));

  /** A gradient over the window, across what is drawn. */
  const gradientPaint = (
    gradient: Pick<GradientStyle, 'style' | 'angle' | 'scale' | 'reverse'> & {
      from: string;
      to: string;
      stops?: GradientStop[];
      noise?: NoiseGradient;
    },
  ) => {
    const field = styleGradientField(inArea, gradient);
    const ramp = gradient.noise ? noiseRamp(gradient.noise) : null;
    const table = ramp
      ? Float32Array.from(ramp, (v) => v / 255)
      : paintStopValues(
          gradient.stops ?? [
            { at: 0, color: gradient.from },
            { at: 1, color: gradient.to },
          ],
        );
    return sized(
      GRADIENT,
      {
        shape: Math.max(0, SHAPES.indexOf(gradient.style)),
        cx: field.cx,
        cy: field.cy,
        cos: Math.cos(field.direction),
        sin: Math.sin(field.direction),
        direction: field.direction,
        length: field.length,
        reverse: gradient.reverse ? 1 : 0,
        count: ramp ? 256 : table.length / 5,
        ramp: ramp ? 1 : 0,
      },
      table,
    );
  };
  /** A built-in pattern over the window, from the picture's corner. */
  const patternOver = (
    pattern: PatternName,
    side: number,
    angle: number,
    color: string,
    background: string,
  ) => {
    const tile = patternTile(pattern, side, color, background);
    const tilePicture = keep(
      pictureOfFloats(
        device,
        tile.width,
        tile.height,
        Float32Array.from(tile.data, (v) => v / 255),
      ),
    );
    const place = patternPlace(
      side,
      angle,
      { x: -area.x, y: -area.y },
      tile.width,
    );
    return keep(
      runGatherPass(
        device,
        PATTERN,
        [tilePicture],
        area.width,
        area.height,
        place,
      ),
    );
  };

  try {
    let content = keep(
      windowOf(device, drawn, area.x, area.y, area.width, area.height),
    );
    const alpha = masks.alphaOf(content);
    // Over what is under the layer, when an effect mixes with it; `cover`
    // keeps where anything is drawn.
    const under = backdrop && blendsUnder(style) ? backdrop : null;
    let out = under
      ? keep(windowOf(device, under, area.x, area.y, area.width, area.height))
      : sized(CLEAR, {});
    let cover = under ? sized(CLEAR, {}) : null;
    const put = (source: Picture, opacity: number, mode: string) => {
      out = blend(out, source, opacity, mode);
      if (cover) cover = blend(cover, source, 100, 'source-over');
    };
    const { dropShadow, outerGlow, innerShadow, innerGlow, stroke } = style;
    const specks = (mask: Picture, noise?: number) =>
      masks.speckle(mask, noise, area.x, area.y);
    /** A glow of `mask`: in its color, or its gradient out from the edge; specked by its noise. */
    const glowing = (mask: Picture, glow: GlowStyle) => {
      if (!glow.gradient) return colored(specks(mask, glow.noise), glow.color);
      return specks(
        masks.glowColors(
          mask,
          paintStopValues(glow.gradient),
          glow.jitter ?? 0,
          area.x,
          area.y,
        ),
        glow.noise,
      );
    };
    const fill = style.fill ?? 100;
    // What the layer draws, unfaded: where effects inside it may show when
    // its Fill fades the content, and what knocks out its drop shadow.
    const shape = fill < 100 ? alpha : null;
    const strokes = stroke
      ? masks.stroke(alpha, stroke.width, stroke.position, unit)
      : null;
    // Under the content. As in Photoshop, an outside stroke is part of the
    // shape that casts the shadow and the glow.
    const caster = strokes?.outside ?? alpha;
    /** `source` with none of it where the layer draws. */
    const outside = (source: Picture) =>
      shape ? composite(source, shape, 'destination-out') : source;
    /** What the rest needs; everything else made so far goes. */
    const live = () => [
      content,
      alpha,
      out,
      cover,
      strokes?.outside,
      strokes?.inside,
    ];
    if (dropShadow) {
      const shadow = colored(
        specks(masks.dropShadow(caster, dropShadow, unit), dropShadow.noise),
        dropShadow.color,
      );
      put(
        dropShadow.knockout === false ? shadow : outside(shadow),
        dropShadow.opacity,
        dropShadow.blend,
      );
      settle(...live());
    }
    if (outerGlow) {
      put(
        outside(glowing(masks.outerGlow(caster, outerGlow, unit), outerGlow)),
        outerGlow.opacity,
        outerGlow.blend,
      );
      settle(...live());
    }
    // A stroke's color, or its gradient across what is drawn, or its
    // pattern from the picture's corner.
    let strokePaint: Paint = stroke?.color ?? '';
    if (stroke?.gradient) {
      strokePaint = gradientPaint({
        ...stroke.gradient,
        scale: 100,
        reverse: false,
      });
    } else if (stroke?.pattern) {
      const side = Math.max(0.5, stroke.pattern.size * unit);
      strokePaint = patternOver(
        stroke.pattern.pattern,
        side,
        0,
        stroke.color,
        stroke.pattern.background,
      );
    }
    const kept = () => [
      ...live(),
      typeof strokePaint === 'string' ? null : strokePaint,
    ];
    if (stroke && strokes?.outside) {
      put(
        outside(painted(strokes.outside, strokePaint)),
        stroke.opacity,
        stroke.blend,
      );
      settle(...kept());
    }
    // On the content, inside its edges: on the content itself, or, when
    // its Fill fades it, over it (and what shows through it) at full
    // strength.
    if (shape) put(content, fill, 'source-over');
    /** An effect inside the shape: on the content (normal), or blended, kept to the shape. */
    const inside = (
      mask: Picture,
      paint: Paint | ((mask: Picture) => Picture),
      opacity: number,
      mode: string,
    ) => {
      const paintOf = (each: Picture) =>
        typeof paint === 'function' ? paint(each) : painted(each, paint);
      if (!shape && mode === 'source-over') {
        content = composite(content, paintOf(mask), 'source-atop', opacity);
      } else if (shape) {
        put(paintOf(masks.within(mask, alpha)), opacity, mode);
      } else {
        content = blend(
          content,
          paintOf(masks.within(mask, alpha)),
          opacity,
          mode,
        );
      }
      settle(...kept());
    };
    /** An overlay's paint over the shape. */
    const overlay = (paint: Paint, opacity: number, mode: string) => {
      const over = fillOf(paint);
      if (shape) {
        put(composite(over, shape, 'destination-in'), opacity, mode);
      } else if (mode === 'source-over') {
        // Painted on, never past what is there.
        content = composite(content, over, 'source-atop', opacity);
      } else {
        // Blended with the content, then cut back to it.
        content = composite(
          blend(content, over, opacity, mode),
          content,
          'destination-in',
        );
      }
      settle(...kept());
    };
    if (style.patternOverlay) {
      const { patternOverlay } = style;
      const side = Math.max(0.5, patternOverlay.size * unit);
      overlay(
        patternOver(
          patternOverlay.pattern,
          side,
          patternOverlay.angle,
          patternOverlay.color,
          patternOverlay.background,
        ),
        patternOverlay.opacity,
        patternOverlay.blend,
      );
    }
    if (style.gradientOverlay) {
      const { gradientOverlay } = style;
      overlay(
        gradientPaint(gradientOverlay),
        gradientOverlay.opacity,
        gradientOverlay.blend,
      );
    }
    if (style.colorOverlay) {
      const { colorOverlay } = style;
      overlay(colorOverlay.color, colorOverlay.opacity, colorOverlay.blend);
    }
    if (style.satin) {
      const { satin } = style;
      // Its mask is inside the shape already.
      const sheen = colored(masks.satin(alpha, satin, unit), satin.color);
      if (shape) put(sheen, satin.opacity, satin.blend);
      else if (satin.blend === 'source-over') {
        content = composite(content, sheen, 'source-atop', satin.opacity);
      } else content = blend(content, sheen, satin.opacity, satin.blend);
      settle(...kept());
    }
    if (innerGlow) {
      inside(
        masks.innerGlow(alpha, innerGlow, unit),
        (mask) => glowing(mask, innerGlow),
        innerGlow.opacity,
        innerGlow.blend,
      );
    }
    if (innerShadow) {
      inside(
        specks(masks.innerShadow(alpha, innerShadow, unit), innerShadow.noise),
        innerShadow.color,
        innerShadow.opacity,
        innerShadow.blend,
      );
    }
    if (stroke && strokes?.inside) {
      inside(strokes.inside, strokePaint, stroke.opacity, stroke.blend);
    }
    if (!shape) put(content, 100, 'source-over');
    // The bevel's light and shade over everything, inside or out as its kind says.
    if (style.bevel) {
      const { bevel } = style;
      const light = masks.bevel(alpha, bevel, unit);
      put(
        colored(light, bevel.highlightColor, 0),
        bevel.highlightOpacity,
        bevel.highlightBlend,
      );
      put(
        colored(light, bevel.shadowColor, 1),
        bevel.shadowOpacity,
        bevel.shadowBlend,
      );
    }
    if (cover) {
      out = keep(
        runGatherPass(device, COVERED, [out, cover], area.width, area.height),
      );
    }
    return windowOf(device, out, -area.x, -area.y, width, height);
  } finally {
    settle();
  }
}
