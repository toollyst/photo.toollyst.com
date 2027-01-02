import { noiseRamp } from '../../core/paint/noise-gradient';
import { paintStopValues } from '../../core/paint/paint-geometry';
import { type PatternName, patternTile } from '../../core/paint/pattern';
import { mapped } from '../../core/pixels/mapped';
import type {
  GlowStyle,
  GradientStyle,
  LayerStyle,
  PatternLook,
  StrokeStyle,
} from '../../layers/style';
import {
  blendsUnder,
  strokeBox,
  styleReach,
  upwards,
} from '../../style/effects';
import {
  patternLay,
  patternPlace,
  patternSide,
  styleGradientField,
  styleStops,
} from '../../style/paint';
import { blendPictures } from './blend';
import { drawnBoxOf } from './bounds';
import { compositePictures } from './composite';
import { type GatherPass, runGatherPass, windowOf } from './gather';
import { gradientPicture, patternPicture } from './paint/paint';
import { type PixelPass, runPixelPass } from './pass';
import {
  closePicture,
  type Picture,
  type PictureBox,
  pictureOfFloats,
} from './picture';
import { styleMasks } from './style-masks';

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

type Window = PictureBox;

/** A paint: a color, or a picture over the window (a gradient or a pattern). */
type Paint = string | Picture;

/**
 * `drawn` (a layer's content on a clear picture) with `style` drawn from
 * it, as a new picture; `drawn` itself when nothing is drawn. Given what
 * is under the layer (`backdrop`, for a layer mixed normally), an effect's
 * blend mixes with it as in Photoshop; given the same shapes solid
 * (`outline`, where their fill is seen through), a stroke goes round those.
 * `pictures`: those its patterns repeat (`stylePictureIds`), by id. All are
 * left to the caller.
 */
export async function styledPicture(
  device: GPUDevice,
  drawn: Picture,
  style: LayerStyle,
  backdrop: Picture | null = null,
  outline: Picture | null = null,
  pictures?: ReadonlyMap<string, Picture>,
): Promise<Picture> {
  const { width, height } = drawn;
  const box = await drawnBoxOf(device, outline ?? drawn);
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
    gradient: Omit<GradientStyle, 'opacity' | 'blend'>,
    across = inArea,
  ) => {
    const field = styleGradientField(across, gradient);
    return keep(
      gradientPicture(
        device,
        area.width,
        area.height,
        field,
        gradient.noise
          ? { ramp: noiseRamp(gradient.noise) }
          : {
              stops: styleStops(gradient),
            },
        gradient.reverse,
      ),
    );
  };
  /** A built-in pattern's tile, drawn at its size. */
  const builtIn = (
    pattern: PatternName,
    side: number,
    color: string,
    background: string,
  ) => {
    const tile = patternTile(pattern, side, color, background);
    return keep(
      pictureOfFloats(
        device,
        tile.width,
        tile.height,
        mapped(new Float32Array(tile.data.length), tile.data, (v) => v / 255),
      ),
    );
  };
  /** An effect's pattern over the window; null for a picture that isn't there. */
  const patternOver = (look: PatternLook, color: string) => {
    const tile =
      look.pattern === 'image'
        ? pictures?.get(look.image ?? '')
        : builtIn(
            look.pattern,
            patternSide(look, unit),
            color,
            look.background,
          );
    if (!tile) return null;
    const { side, angle, origin } = patternLay(look, unit, area, tile);
    const place = patternPlace(side, angle, origin, tile.width);
    return keep(patternPicture(device, tile, place, area.width, area.height));
  };

  try {
    let content = keep(
      windowOf(device, drawn, area.x, area.y, area.width, area.height),
    );
    const alpha = masks.alphaOf(content);
    const round =
      outline &&
      masks.alphaOf(
        keep(
          windowOf(device, outline, area.x, area.y, area.width, area.height),
        ),
      );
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
    const { outerGlow, innerGlow } = style;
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
    const shape = fill < 100 || round ? alpha : null;
    // From the lowest up, as they are drawn; the first listed is the upper.
    const strokes = upwards(style.stroke).map((stroke) => ({
      stroke,
      ...(round
        ? masks.outlined(round, stroke.width, stroke.position, unit)
        : masks.stroke(alpha, stroke.width, stroke.position, unit)),
    }));
    // Under the content. As in Photoshop, an outside stroke is part of the
    // shape that casts the shadow and the glow.
    const caster =
      [...(round ? [{ outside: alpha }] : []), ...strokes]
        .flatMap((each) => each.outside ?? [])
        .reduce<Picture | null>(
          (under, each) =>
            under ? blend(under, each, 100, 'source-over') : each,
          null,
        ) ?? alpha;
    /** `source` with none of it where the layer draws. */
    const outside = (source: Picture) =>
      shape ? composite(source, shape, 'destination-out') : source;
    /** What the rest needs; everything else made so far goes. */
    const live = () => [
      content,
      alpha,
      out,
      cover,
      caster,
      ...strokes.flatMap((each) => [each.outside, each.inside]),
    ];
    for (const dropShadow of upwards(style.dropShadow)) {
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
    const paintOfStroke = (stroke: StrokeStyle): Paint => {
      if (stroke.gradient) {
        return gradientPaint(
          { scale: 100, reverse: false, ...stroke.gradient },
          strokeBox(inArea, stroke, unit),
        );
      }
      return (
        (stroke.pattern && patternOver(stroke.pattern, stroke.color)) ??
        stroke.color
      );
    };
    for (const { stroke, outside: ring } of strokes) {
      if (!ring) continue;
      put(
        round
          ? painted(ring, paintOfStroke(stroke))
          : outside(painted(ring, paintOfStroke(stroke))),
        stroke.opacity,
        stroke.blend,
      );
      settle(...live());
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
      settle(...live());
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
      settle(...live());
    };
    if (style.patternOverlay) {
      const { patternOverlay } = style;
      const paint = patternOver(patternOverlay, patternOverlay.color);
      if (paint) overlay(paint, patternOverlay.opacity, patternOverlay.blend);
    }
    for (const gradientOverlay of upwards(style.gradientOverlay)) {
      overlay(
        gradientPaint(gradientOverlay),
        gradientOverlay.opacity,
        gradientOverlay.blend,
      );
    }
    for (const colorOverlay of upwards(style.colorOverlay)) {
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
      settle(...live());
    }
    if (innerGlow) {
      inside(
        masks.innerGlow(alpha, innerGlow, unit),
        (mask) => glowing(mask, innerGlow),
        innerGlow.opacity,
        innerGlow.blend,
      );
    }
    for (const innerShadow of upwards(style.innerShadow)) {
      inside(
        specks(masks.innerShadow(alpha, innerShadow, unit), innerShadow.noise),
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
