import {
  type BevelKind,
  BLEND_IF_CHANNELS,
  type BlendIf,
  type BlendIfRange,
  CONTOURS,
  contourCurve,
  type FormValues,
  FULL_RANGE,
  GLOBAL_LIGHT,
  type GlowStyle,
  type GradientStyle,
  givenProps,
  isFullRange,
  type LayerStyle,
  type NoiseGradient,
  type OverlayStyle,
  type PatternLook,
  type ShadowStyle,
  type Size,
  STYLE_PROPS,
  type StrokeStyle,
  styleValues,
} from '@photo/engine';

type GradientOverlayKind = GradientStyle['style'];

import type { GlobalLight } from '../layers/global-light';
import {
  blendToPsd,
  canvasBlendFromPsd,
  colorFromPsd,
  colorToPsd,
  type PsdBevel,
  type PsdBlendingRanges,
  type PsdContour,
  type PsdEffects,
  type PsdGlow,
  type PsdGradient,
  type PsdGradientOverlay,
  type PsdShadow,
  type PsdUnits,
} from './psd';
import { gradientFromPsd, gradientToPsd } from './psd-gradient';
import {
  overlaidPattern,
  type PatternLies,
  type PatternToPsd,
  type PsdPatternUse,
} from './psd-pattern';

/*
 * A layer's style and Photoshop's layer effects, both ways: the drop
 * shadow, inner shadow, outer and inner glow, stroke, color overlay (solid
 * fill), gradient overlay, satin, and bevel & emboss, with their blend
 * modes and contours. Lengths are pixels of the file there and % of its
 * shorter side here.
 */

/** Photoshop's names of the contour presets. */
const CONTOUR_NAMES: Record<(typeof CONTOURS)[number], string> = {
  linear: 'Linear',
  cone: 'Cone',
  'cone-inverted': 'Cone - Inverted',
  gaussian: 'Gaussian',
  'half-round': 'Half Round',
  ring: 'Ring',
  'ring-double': 'Ring - Double',
  'rolling-slope': 'Rolling Slope - Descending',
  'rounded-steps': 'Rounded Steps',
  sawtooth: 'Sawtooth 1',
  'cove-deep': 'Cove - Deep',
  'cove-shallow': 'Cove - Shallow',
};

/** A file's contour as a preset's name: by its name; Linear for one of its own (said). */
function contourFromPsd(
  contour: PsdContour | undefined,
  skip: (phrase: string) => void,
): string {
  if (!contour) return 'linear';
  const found = CONTOURS.find(
    (name) => CONTOUR_NAMES[name].toLowerCase() === contour.name.toLowerCase(),
  );
  if (!found) skip('contours of their own (as Linear)');
  return found ?? 'linear';
}

/** An effect's noise (the file's 0–1), when it has any. */
const noiseFromPsd = (noise: number | undefined) =>
  noise && noise > 0 ? { noise: Math.round(noise * 100) } : {};

/** A glow's Range from a file's 0–1, kept when not 50 %. */
const rangeFromPsd = (range: number | undefined) => {
  const value = range === undefined ? 50 : Math.round(range * 100);
  return value !== 50 ? { range: Math.max(1, Math.min(100, value)) } : {};
};

/** A satin's contour, kept when not Linear (its sheen as it was). */
const satinContour = (contour: string) =>
  contour === 'linear' ? {} : { contour };

/** Whether an effect's eye is open, as a file says it. */
const eye = ({ hidden }: { hidden?: boolean }) => ({ enabled: !hidden });

/** A preset contour as a file's: its name and its curve, 0–255. */
function contourToPsd(name: string): PsdContour {
  const known = CONTOURS.find((each) => each === name) ?? 'linear';
  const curve = contourCurve(known);
  return {
    name: CONTOUR_NAMES[known],
    curve: Array.from({ length: 17 }, (_, i) => ({
      x: i * 16 - (i === 16 ? 1 : 0),
      y: Math.round(Math.max(0, Math.min(1, curve(i / 16))) * 255),
    })),
  };
}

/** A gradient's kind as a style draws it: linear for one it doesn't have. */
const gradientKind = (kind: string | undefined): GradientOverlayKind =>
  (['radial', 'reflected', 'angle', 'diamond'].includes(kind ?? '')
    ? kind
    : 'linear') as GradientOverlayKind;

/** A file's 0–1 as %. */
const percentOf = (scale: number | undefined) =>
  Math.round((scale ?? 1) * 1e4) / 100;

/** A file's gradient as a style's: its colors, and how and where it is laid. */
function gradientOf(
  file: PsdGradient | undefined,
  {
    interpolationMethod,
    offset,
  }: Pick<PsdGradientOverlay, 'interpolationMethod' | 'offset'>,
): Pick<
  GradientStyle,
  'from' | 'to' | 'stops' | 'noise' | 'between' | 'x' | 'y'
> {
  const share = (at: number | undefined) => Math.round((at ?? 0) * 1e4) / 100;
  const { from, to, stops, between } = gradientFromPsd(
    file ?? { type: 'solid' },
    interpolationMethod,
  );
  return {
    from,
    to,
    ...(stops.length && {
      stops: [
        { at: 0, color: from },
        ...stops.map((stop) => ({ at: stop.at / 100, color: stop.color })),
        { at: 1, color: to },
      ],
    }),
    ...(file?.type === 'noise'
      ? { noise: noiseGradientFromPsd(file) }
      : between !== 'plain' && { between }),
    ...(offset?.x && { x: share(offset.x) }),
    ...(offset?.y && { y: share(offset.y) }),
  };
}

/** Pixels of the file per % of its shorter side. */
const unitOf = (file: Size) => Math.min(file.width, file.height) / 100;

type PsdEffect = { enabled?: boolean; present?: boolean };

/**
 * An effect that is in the file: on, or put there and hidden by its eye. One
 * that only says how it would be isn't there.
 */
const on = <T extends PsdEffect>(effect: T | undefined) =>
  effect && (effect.enabled !== false || effect.present === true)
    ? effect
    : undefined;

/** What says that a file's effect is hidden, when it is. */
const hiding = ({ enabled }: PsdEffect) =>
  enabled === false ? { hidden: true } : {};

/** All of a kind that are there, the upper first, as a style's. */
function every<T extends PsdEffect, S extends object>(
  effects: T[] | undefined,
  read: (effect: T) => S,
): (S & { hidden?: boolean })[] {
  return (effects ?? []).flatMap((effect) =>
    on(effect) ? [{ ...read(effect), ...hiding(effect) }] : [],
  );
}

/**
 * A layer's style values (the switches and settings of the effects on,
 * every other effect off) for a Photoshop layer's effects; null when none
 * is on. What can't be kept is said by `skip`.
 */
export function styleFromPsd(
  effects: PsdEffects | undefined,
  file: Size,
  skip: (phrase: string) => void,
  light: GlobalLight = GLOBAL_LIGHT,
  patternIn: (use: PsdPatternUse) => PatternLies | null = () => null,
): FormValues | null {
  if (!effects) return null;
  const length = (units: PsdUnits | undefined) =>
    ((units?.value ?? 0) * (effects.scale ?? 1)) / unitOf(file);
  const color = (
    value: Parameters<typeof colorFromPsd>[0],
    fallback: string,
  ) => (value ? colorFromPsd(value) : fallback);
  /** An effect's blend mode, `own` (Photoshop's for it) when the file says none. */
  const blendOf = (mode: string | undefined, own = 'normal') => {
    const blend = canvasBlendFromPsd(mode ?? own);
    if (!blend) skip('blend modes of layer styles (as Normal)');
    return blend ?? 'source-over';
  };
  const shadowOf = (shadow: PsdShadow): ShadowStyle => ({
    color: color(shadow.color, '#000000'),
    opacity: Math.round((shadow.opacity ?? 0.75) * 100),
    angle: shadow.useGlobalLight ? light.angle : (shadow.angle ?? 120),
    ...(shadow.useGlobalLight ? { global: true } : {}),
    distance: length(shadow.distance),
    size: length(shadow.size),
    spread: shadow.choke?.value ?? 0,
    blend: blendOf(shadow.blendMode, 'multiply'),
    contour: contourFromPsd(shadow.contour, skip),
    ...noiseFromPsd(shadow.noise),
  });
  const glowOf = (glow: PsdGlow): GlowStyle => ({
    color: color(glow.color, '#ffffbe'),
    opacity: Math.round((glow.opacity ?? 0.75) * 100),
    size: length(glow.size),
    spread: glow.choke?.value ?? 0,
    blend: blendOf(glow.blendMode, 'screen'),
    contour: contourFromPsd(glow.contour, skip),
    ...noiseFromPsd(glow.noise),
    ...(glow.technique === 'precise' ? { precise: true } : {}),
    ...rangeFromPsd(glow.range),
  });

  const patternOf = (use: PsdPatternUse | undefined): PatternLook | null => {
    const lies = use && patternIn(use);
    return lies
      ? { pattern: 'image', background: 'transparent', ...lies }
      : null;
  };

  const style: LayerStyle = {};
  const dropShadow = every(effects.dropShadow, (shadow) => ({
    ...shadowOf(shadow),
    knockout: shadow.layerConceals !== false,
  }));
  if (dropShadow.length) style.dropShadow = dropShadow;
  const innerShadow = every(effects.innerShadow, shadowOf);
  if (innerShadow.length) style.innerShadow = innerShadow;
  const outerGlow = on(effects.outerGlow);
  if (outerGlow) {
    style.outerGlow = { ...glowOf(outerGlow), ...hiding(outerGlow) };
  }
  const innerGlow = on(effects.innerGlow);
  if (innerGlow) {
    style.innerGlow = {
      ...glowOf(innerGlow),
      ...hiding(innerGlow),
      source: innerGlow.source === 'center' ? 'center' : 'edge',
    };
  }
  const stroke = every(effects.stroke, (stroke): StrokeStyle => {
    const pattern =
      stroke.fillType === 'pattern' ? patternOf(stroke.pattern) : null;
    if (stroke.fillType === 'pattern' && !pattern) {
      skip('pattern strokes (as a color)');
    }
    const gradient =
      stroke.fillType === 'gradient' ? (stroke.gradient ?? null) : null;
    if (gradient?.style === 'shape burst') {
      skip('stroke gradients along the edge (as linear)');
    }
    return {
      color: color(stroke.color, '#000000'),
      opacity: Math.round((stroke.opacity ?? 1) * 100),
      width: length(stroke.size),
      position: stroke.position ?? 'outside',
      blend: blendOf(stroke.blendMode),
      ...(pattern && { pattern }),
      ...(gradient && {
        gradient: {
          ...gradientOf(gradient, gradient),
          style: gradientKind(gradient.style),
          angle: gradient.angle ?? 0,
          scale: percentOf(gradient.scale),
          reverse: gradient.reverse === true,
        },
      }),
    };
  });
  if (stroke.length) style.stroke = stroke;
  const colorOverlay = every(effects.solidFill, (fill): OverlayStyle => {
    const blend = canvasBlendFromPsd(fill.blendMode);
    if (!blend) skip('blend modes of layer styles (as Normal)');
    return {
      color: color(fill.color, '#ff0000'),
      opacity: Math.round((fill.opacity ?? 1) * 100),
      blend: blend ?? 'source-over',
    };
  });
  if (colorOverlay.length) style.colorOverlay = colorOverlay;
  const gradientOverlay = every(
    effects.gradientOverlay,
    (gradient): GradientStyle => {
      const blend = canvasBlendFromPsd(gradient.blendMode);
      if (!blend) skip('blend modes of layer styles (as Normal)');
      const file = gradient.gradient;
      if (gradient.align === false) {
        skip('gradient overlays over the whole picture (over the layer)');
      }
      return {
        ...gradientOf(file, gradient),
        style: gradientKind(gradient.type),
        angle: gradient.angle ?? 0,
        scale: percentOf(gradient.scale),
        reverse: gradient.reverse === true,
        opacity: Math.round((gradient.opacity ?? 1) * 100),
        blend: blend ?? 'source-over',
      };
    },
  );
  if (gradientOverlay.length) style.gradientOverlay = gradientOverlay;
  const satin = on(effects.satin);
  if (satin) {
    const blend = canvasBlendFromPsd(satin.blendMode);
    if (!blend) skip('blend modes of layer styles (as Normal)');
    style.satin = {
      ...hiding(satin),
      color: color(satin.color, '#000000'),
      opacity: Math.round((satin.opacity ?? 0.5) * 100),
      blend: blend ?? 'multiply',
      angle: satin.angle ?? 19,
      distance: length(satin.distance),
      size: length(satin.size),
      invert: satin.invert !== false,
      ...satinContour(contourFromPsd(satin.contour, skip)),
    };
  }
  const bevel = on(effects.bevel);
  if (bevel) {
    const kinds: Record<string, BevelKind> = {
      'inner bevel': 'inner',
      'outer bevel': 'outer',
      emboss: 'emboss',
      'pillow emboss': 'pillow',
    };
    if (bevel.style === 'stroke emboss') {
      skip('stroke embosses (as an inner bevel)');
    }
    style.bevel = {
      ...hiding(bevel),
      kind: kinds[bevel.style ?? 'inner bevel'] ?? 'inner',
      technique: bevel.technique?.startsWith('chisel') ? 'chisel' : 'smooth',
      depth: bevel.strength ?? 100,
      down: bevel.direction === 'down',
      size: length(bevel.size),
      soften: length(bevel.soften),
      angle: bevel.useGlobalLight ? light.angle : (bevel.angle ?? 120),
      altitude: bevel.useGlobalLight ? light.altitude : (bevel.altitude ?? 30),
      ...(bevel.useGlobalLight ? { global: true } : {}),
      highlightColor: color(bevel.highlightColor, '#ffffff'),
      highlightOpacity: Math.round((bevel.highlightOpacity ?? 0.75) * 100),
      shadowColor: color(bevel.shadowColor, '#000000'),
      shadowOpacity: Math.round((bevel.shadowOpacity ?? 0.75) * 100),
      highlightBlend: blendOf(bevel.highlightBlendMode, 'screen'),
      shadowBlend: blendOf(bevel.shadowBlendMode, 'multiply'),
      // The file's bevel contour is its gloss; the sides' own is not read.
      contour: 'linear',
      gloss: contourFromPsd(bevel.contour, skip),
    };
  }
  const overlaid = on(effects.patternOverlay);
  const overlay = overlaid && patternOf(overlaidPattern(overlaid));
  if (overlay) {
    style.patternOverlay = {
      ...overlay,
      ...hiding(overlaid),
      color: '#000000',
      opacity: Math.round((overlaid.opacity ?? 1) * 100),
      blend: blendOf(overlaid.blendMode),
    };
  } else if (overlaid) skip('pattern overlays');
  if (!Object.keys(style).length) return null;
  if (effects.disabled) style.hidden = true;
  // In range, as a form would keep them.
  return givenProps(STYLE_PROPS, styleValues(style)) as FormValues;
}

/** A noise gradient as a file keeps it (its ranges 0–1). */
export type PsdNoise = {
  roughness?: number;
  colorModel?: string;
  randomSeed?: number;
  restrictColors?: boolean;
  addTransparency?: boolean;
  min?: number[];
  max?: number[];
};

/** A file's noise gradient (its ranges 0–1) as a style keeps it. */
export const noiseGradientFromPsd = (file: PsdNoise): NoiseGradient => {
  const range = (values: number[], fallback: number) =>
    [0, 1, 2].map((c) =>
      Math.round(Math.max(0, Math.min(1, values[c] ?? fallback)) * 100),
    ) as [number, number, number];
  return {
    roughness: Math.round(Math.max(0, Math.min(1, file.roughness ?? 1)) * 100),
    // Photoshop's HSL is close to HSB here.
    model:
      file.colorModel === 'lab'
        ? 'lab'
        : file.colorModel?.startsWith('hs')
          ? 'hsb'
          : 'rgb',
    low: range(file.min ?? [], 0),
    high: range(file.max ?? [], 1),
    restrict: file.restrictColors === true,
    transparency: file.addTransparency === true,
    seed: Math.max(0, Math.min(99999, Math.round(file.randomSeed ?? 1))),
  };
};

/** A noise gradient as a file keeps it (its ranges 0–1, transparency's too). */
const noiseToPsd = (noise: NoiseGradient) => ({
  name: 'Custom',
  type: 'noise' as const,
  roughness: noise.roughness / 100,
  colorModel: noise.model,
  randomSeed: noise.seed,
  restrictColors: noise.restrict,
  addTransparency: noise.transparency,
  min: [...noise.low.map((n) => n / 100), 0],
  max: [...noise.high.map((n) => n / 100), 1],
});

/** A style's gradient as a file keeps it: its colors (or its noise), how they are mixed and where its middle is. */
function laidToPsd({
  noise,
  stops,
  from,
  to,
  between,
  x = 0,
  y = 0,
}: Pick<
  GradientStyle,
  'from' | 'to' | 'stops' | 'noise' | 'between' | 'x' | 'y'
>) {
  const { gradient, interpolationMethod } = gradientToPsd(
    stops ?? [
      { at: 0, color: from },
      { at: 1, color: to },
    ],
    between,
  );
  return {
    gradient: noise ? noiseToPsd(noise) : gradient,
    interpolationMethod,
    ...((x || y) && { offset: { x: x / 100, y: y / 100 } }),
  };
}

/** The same as a stroke keeps it: all in the gradient itself. */
const strokeGradientToPsd = (stroke: Parameters<typeof laidToPsd>[0]) => {
  const { gradient, ...lay } = laidToPsd(stroke);
  return { ...gradient, ...lay };
};

/** The common part of a Photoshop effect that is on, drawn normally. */
const shown = (opacity: number, color: string) => ({
  present: true,
  showInDialog: true,
  enabled: true,
  blendMode: 'normal',
  color: colorToPsd(color),
  opacity: opacity / 100,
});

/** A layer's style as Photoshop's layer effects, its lengths in pixels of `file` and its patterns among the file's. */
export function styleToPsd(
  style: LayerStyle,
  file: Size,
  patternToPsd: PatternToPsd,
): PsdEffects {
  const px = (percent: number): PsdUnits => ({
    units: 'Pixels',
    value: Math.round(percent * unitOf(file) * 100) / 100,
  });
  const shadow = (each: ShadowStyle): PsdShadow => ({
    ...shown(each.opacity, each.color),
    blendMode: blendToPsd(each.blend),
    angle: each.angle,
    distance: px(each.distance),
    size: px(each.size),
    choke: { units: 'Pixels', value: each.spread },
    useGlobalLight: each.global === true,
    contour: contourToPsd(each.contour),
    noise: (each.noise ?? 0) / 100,
  });
  const glow = (each: GlowStyle): PsdGlow => ({
    ...shown(each.opacity, each.color),
    blendMode: blendToPsd(each.blend),
    size: px(each.size),
    choke: { units: 'Pixels', value: each.spread },
    contour: contourToPsd(each.contour),
    noise: (each.noise ?? 0) / 100,
    technique: each.precise ? 'precise' : 'softer',
    range: (each.range ?? 50) / 100,
    jitter: (each.jitter ?? 0) / 100,
  });
  const { dropShadow, innerShadow, outerGlow, innerGlow, stroke } = style;
  const { colorOverlay, gradientOverlay, patternOverlay, satin, bevel } = style;
  const overlaid =
    patternOverlay && patternToPsd(patternOverlay, patternOverlay.color, file);
  const gradientOf = (each: GradientStyle): PsdGradientOverlay => ({
    present: true,
    showInDialog: true,
    enabled: true,
    blendMode: blendToPsd(each.blend),
    opacity: each.opacity / 100,
    type: each.style,
    angle: each.angle,
    scale: each.scale / 100,
    reverse: each.reverse,
    align: true,
    ...laidToPsd(each),
  });
  const bevelOf = (each: NonNullable<typeof bevel>): PsdBevel => ({
    present: true,
    showInDialog: true,
    enabled: true,
    style: {
      inner: 'inner bevel',
      outer: 'outer bevel',
      emboss: 'emboss',
      pillow: 'pillow emboss',
    }[each.kind],
    technique: each.technique === 'chisel' ? 'chisel hard' : 'smooth',
    strength: each.depth,
    direction: each.down ? 'down' : 'up',
    size: px(each.size),
    soften: px(each.soften),
    angle: each.angle,
    altitude: each.altitude,
    useGlobalLight: each.global === true,
    highlightBlendMode: blendToPsd(each.highlightBlend),
    highlightColor: colorToPsd(each.highlightColor),
    highlightOpacity: each.highlightOpacity / 100,
    shadowBlendMode: blendToPsd(each.shadowBlend),
    contour: contourToPsd(each.gloss),
    shadowColor: colorToPsd(each.shadowColor),
    shadowOpacity: each.shadowOpacity / 100,
  });
  const strokePattern = (each: NonNullable<typeof stroke>[number]) => {
    const pattern =
      each.pattern && patternToPsd(each.pattern, each.color, file);
    return pattern
      ? {
          fillType: 'pattern' as const,
          pattern: { ...pattern, linked: false },
        }
      : { fillType: 'color' as const };
  };
  return {
    ...(style.hidden && { disabled: true }),
    ...(gradientOverlay && {
      gradientOverlay: gradientOverlay.map((each) => ({
        ...gradientOf(each),
        ...eye(each),
      })),
    }),
    ...(patternOverlay &&
      overlaid && {
        patternOverlay: {
          present: true,
          showInDialog: true,
          enabled: !patternOverlay.hidden,
          blendMode: blendToPsd(patternOverlay.blend),
          opacity: patternOverlay.opacity / 100,
          scale: overlaid.scale,
          angle: overlaid.angle,
          phase: overlaid.phase,
          // From the picture's corner, wherever the layer goes.
          align: false,
          pattern: { id: overlaid.id, name: overlaid.name },
        },
      }),
    ...(satin && {
      satin: {
        ...shown(satin.opacity, satin.color),
        ...eye(satin),
        blendMode: blendToPsd(satin.blend),
        angle: satin.angle,
        distance: px(satin.distance),
        size: px(satin.size),
        invert: satin.invert,
        contour: contourToPsd(satin.contour ?? 'linear'),
      },
    }),
    ...(bevel && { bevel: { ...bevelOf(bevel), ...eye(bevel) } }),
    ...(dropShadow && {
      dropShadow: dropShadow.map((each) => ({
        ...shadow(each),
        ...eye(each),
        layerConceals: each.knockout !== false,
      })),
    }),
    ...(innerShadow && {
      innerShadow: innerShadow.map((each) => ({
        ...shadow(each),
        ...eye(each),
      })),
    }),
    ...(outerGlow && { outerGlow: { ...glow(outerGlow), ...eye(outerGlow) } }),
    ...(innerGlow && {
      innerGlow: {
        ...glow(innerGlow),
        ...eye(innerGlow),
        source: innerGlow.source ?? 'edge',
      },
    }),
    ...(stroke && {
      stroke: stroke.map((each) => ({
        ...shown(each.opacity, each.color),
        ...eye(each),
        blendMode: blendToPsd(each.blend),
        size: px(each.width),
        position: each.position,
        ...(each.gradient
          ? {
              fillType: 'gradient' as const,
              gradient: {
                ...strokeGradientToPsd(each.gradient),
                style: each.gradient.style,
                angle: each.gradient.angle,
                scale: (each.gradient.scale ?? 100) / 100,
                reverse: each.gradient.reverse === true,
                align: true,
              },
            }
          : strokePattern(each)),
      })),
    }),
    ...(colorOverlay && {
      solidFill: colorOverlay.map((each) => ({
        ...shown(each.opacity, each.color),
        ...eye(each),
        blendMode: blendToPsd(each.blend),
      })),
    }),
  };
}

const rangeOf = (four: number[] | undefined): BlendIfRange =>
  four && four.length >= 4
    ? {
        black: four[0],
        blackSplit: four[1],
        whiteSplit: four[2],
        white: four[3],
      }
    : FULL_RANGE;

const fourOf = (range: BlendIfRange) => [
  range.black,
  range.blackSplit,
  range.whiteSplit,
  range.white,
];

/**
 * A layer's Blend If values for Photoshop's blending ranges: gray when it
 * narrows, else the first color channel that does; null when every range
 * is full.
 */
export function blendIfFromPsd(
  ranges: PsdBlendingRanges | undefined,
  skip: (phrase: string) => void,
): FormValues | null {
  if (!ranges) return null;
  const choices = [
    {
      self: rangeOf(ranges.compositeGrayBlendSource),
      under: rangeOf(ranges.compositeGraphBlendDestinationRange),
    },
    ...(ranges.ranges ?? []).slice(0, 3).map((each) => ({
      self: rangeOf(each.sourceRange),
      under: rangeOf(each.destRange),
    })),
  ];
  const narrow = choices
    .map((choice, index) => ({ ...choice, index }))
    .filter(({ self, under }) => !isFullRange(self) || !isFullRange(under));
  if (!narrow.length) return null;
  if (narrow.length > 1) skip('Blend If on more than one channel (the first)');
  const [{ self, under, index }] = narrow;
  return {
    styleBlendIf: true,
    styleBlendIfChannel: BLEND_IF_CHANNELS[index],
    styleBlendIfSelfBlack: self.black,
    styleBlendIfSelfBlackFade: self.blackSplit,
    styleBlendIfSelfWhiteFade: self.whiteSplit,
    styleBlendIfSelfWhite: self.white,
    styleBlendIfUnderBlack: under.black,
    styleBlendIfUnderBlackFade: under.blackSplit,
    styleBlendIfUnderWhiteFade: under.whiteSplit,
    styleBlendIfUnderWhite: under.white,
  };
}

/** A layer's Blend If as Photoshop's blending ranges. */
export function blendIfToPsd(blendIf: BlendIf): PsdBlendingRanges {
  const full = fourOf(FULL_RANGE);
  const on = (channel: string) => channel === blendIf.channel;
  return {
    compositeGrayBlendSource: on('gray') ? fourOf(blendIf.self) : full,
    compositeGraphBlendDestinationRange: on('gray')
      ? fourOf(blendIf.under)
      : full,
    ranges: ['red', 'green', 'blue'].map((channel) => ({
      sourceRange: on(channel) ? fourOf(blendIf.self) : full,
      destRange: on(channel) ? fourOf(blendIf.under) : full,
    })),
  };
}
