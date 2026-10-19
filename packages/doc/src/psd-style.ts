import {
  type BevelKind,
  BLEND_IF_CHANNELS,
  type BlendIf,
  type BlendIfRange,
  type FormValues,
  FULL_RANGE,
  type GlowStyle,
  isFullRange,
  type LayerStyle,
  normalizeProps,
  type ShadowStyle,
  type Size,
  STYLE_PROPS,
  styleValues,
} from '@photo/engine';

import {
  blendFromPsd,
  blendToPsd,
  colorFromPsd,
  colorToPsd,
  type PsdBevel,
  type PsdBlendingRanges,
  type PsdEffects,
  type PsdGlow,
  type PsdGradientOverlay,
  type PsdShadow,
  type PsdUnits,
} from './psd';

/*
 * A layer's style and Photoshop's layer effects, both ways: the drop
 * shadow, inner shadow, outer and inner glow, stroke, color overlay (solid
 * fill), gradient overlay, satin, and bevel & emboss. Lengths are pixels of the file there and % of its shorter
 * side here. The effects are drawn normally here: a shadow's multiply and
 * a glow's screen (Photoshop's own) look the same in black and in light
 * colors and go in as Normal; other blend modes are said.
 */

/** Pixels of the file per % of its shorter side. */
const unitOf = (file: Size) => Math.min(file.width, file.height) / 100;

const on = <T extends { enabled?: boolean }>(effect: T | undefined) =>
  effect && effect.enabled !== false ? effect : undefined;

/** The first of a kind that is on; more than one said. */
function first<T extends { enabled?: boolean }>(
  effects: T[] | undefined,
  skip: (phrase: string) => void,
): T | undefined {
  const shown = (effects ?? []).filter((effect) => effect.enabled !== false);
  if (shown.length > 1) {
    skip('more than one shadow, stroke or color overlay of a kind');
  }
  return shown[0];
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
): FormValues | null {
  if (!effects || effects.disabled) return null;
  const length = (units: PsdUnits | undefined) =>
    ((units?.value ?? 0) * (effects.scale ?? 1)) / unitOf(file);
  const color = (value: Parameters<typeof colorFromPsd>[0], fallback: string) =>
    colorFromPsd(value) ?? fallback;
  const blendIs = (mode: string | undefined, ...kept: string[]) => {
    if (mode !== undefined && !['normal', ...kept].includes(mode)) {
      skip('blend modes of layer styles (as Normal)');
    }
  };
  const shadowOf = (shadow: PsdShadow, own: string): ShadowStyle => {
    blendIs(shadow.blendMode, own);
    return {
      color: color(shadow.color, '#000000'),
      opacity: Math.round((shadow.opacity ?? 0.75) * 100),
      angle: shadow.angle ?? 120,
      distance: length(shadow.distance),
      size: length(shadow.size),
      spread: shadow.choke?.value ?? 0,
    };
  };
  const glowOf = (glow: PsdGlow): GlowStyle => {
    blendIs(glow.blendMode, 'screen');
    return {
      color: color(glow.color, '#ffffbe'),
      opacity: Math.round((glow.opacity ?? 0.75) * 100),
      size: length(glow.size),
      spread: glow.choke?.value ?? 0,
    };
  };

  const style: LayerStyle = {};
  const dropShadow = first(effects.dropShadow, skip);
  if (dropShadow) style.dropShadow = shadowOf(dropShadow, 'multiply');
  const innerShadow = first(effects.innerShadow, skip);
  if (innerShadow) style.innerShadow = shadowOf(innerShadow, 'multiply');
  const outerGlow = on(effects.outerGlow);
  if (outerGlow) style.outerGlow = glowOf(outerGlow);
  const innerGlow = on(effects.innerGlow);
  if (innerGlow) {
    if (innerGlow.source === 'center') {
      skip('inner glows from the center (from the edges)');
    }
    style.innerGlow = glowOf(innerGlow);
  }
  const stroke = first(effects.stroke, skip);
  if (stroke) {
    blendIs(stroke.blendMode);
    if (stroke.fillType && stroke.fillType !== 'color') {
      skip('gradient and pattern strokes (as a color)');
    }
    style.stroke = {
      color: color(stroke.color, '#000000'),
      opacity: Math.round((stroke.opacity ?? 1) * 100),
      width: length(stroke.size),
      position: stroke.position ?? 'outside',
    };
  }
  const fill = first(effects.solidFill, skip);
  if (fill) {
    const blend = blendFromPsd(fill.blendMode);
    if (!blend) skip('blend modes of layer styles (as Normal)');
    style.colorOverlay = {
      color: color(fill.color, '#ff0000'),
      opacity: Math.round((fill.opacity ?? 1) * 100),
      blend: blend ?? 'source-over',
    };
  }
  const gradient = first(effects.gradientOverlay, skip);
  if (gradient) {
    const blend = blendFromPsd(gradient.blendMode);
    if (!blend) skip('blend modes of layer styles (as Normal)');
    const stops = gradient.gradient?.colorStops ?? [];
    if (gradient.gradient?.type === 'noise' || stops.length > 2) {
      skip('gradient overlays of more than two colors (their ends)');
    }
    if (
      (gradient.gradient?.opacityStops ?? []).some((stop) => stop.opacity < 1)
    ) {
      skip('see-through gradient overlays (solid)');
    }
    const kind = gradient.type ?? 'linear';
    if (!['linear', 'radial', 'reflected'].includes(kind)) {
      skip('angle and diamond gradient overlays (as linear)');
    }
    const ends = [...stops].sort((a, b) => a.location - b.location);
    style.gradientOverlay = {
      from: color(ends[0]?.color, '#000000'),
      to: color(ends.at(-1)?.color, '#ffffff'),
      style: (['radial', 'reflected'].includes(kind) ? kind : 'linear') as
        | 'linear'
        | 'radial'
        | 'reflected',
      angle: gradient.angle ?? 90,
      scale: gradient.scale ?? 100,
      reverse: gradient.reverse === true,
      opacity: Math.round((gradient.opacity ?? 1) * 100),
      blend: blend ?? 'source-over',
    };
  }
  const satin = on(effects.satin);
  if (satin) {
    const blend = blendFromPsd(satin.blendMode);
    if (!blend) skip('blend modes of layer styles (as Normal)');
    style.satin = {
      color: color(satin.color, '#000000'),
      opacity: Math.round((satin.opacity ?? 0.5) * 100),
      blend: blend ?? 'multiply',
      angle: satin.angle ?? 19,
      distance: length(satin.distance),
      size: length(satin.size),
      invert: satin.invert !== false,
    };
  }
  const bevel = on(effects.bevel);
  if (bevel) {
    if (
      (bevel.highlightBlendMode ?? 'screen') !== 'screen' ||
      (bevel.shadowBlendMode ?? 'multiply') !== 'multiply'
    ) {
      skip('blend modes of layer styles (as Normal)');
    }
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
      kind: kinds[bevel.style ?? 'inner bevel'] ?? 'inner',
      technique: bevel.technique?.startsWith('chisel') ? 'chisel' : 'smooth',
      depth: bevel.strength ?? 100,
      down: bevel.direction === 'down',
      size: length(bevel.size),
      soften: length(bevel.soften),
      angle: bevel.angle ?? 120,
      altitude: bevel.altitude ?? 30,
      highlightColor: color(bevel.highlightColor, '#ffffff'),
      highlightOpacity: Math.round((bevel.highlightOpacity ?? 0.75) * 100),
      shadowColor: color(bevel.shadowColor, '#000000'),
      shadowOpacity: Math.round((bevel.shadowOpacity ?? 0.75) * 100),
    };
  }
  if (on(effects.patternOverlay)) skip('pattern overlays');
  if (!Object.keys(style).length) return null;
  // In range, as a form would keep them.
  const values = styleValues(style);
  const kept = normalizeProps(STYLE_PROPS, values) as FormValues;
  return Object.fromEntries(Object.keys(values).map((key) => [key, kept[key]]));
}

/** The common part of a Photoshop effect that is on, drawn normally. */
const shown = (opacity: number, color: string) => ({
  present: true,
  showInDialog: true,
  enabled: true,
  blendMode: 'normal',
  color: colorToPsd(color),
  opacity: opacity / 100,
});

/** A layer's style as Photoshop's layer effects, its lengths in pixels of `file`. */
export function styleToPsd(style: LayerStyle, file: Size): PsdEffects {
  const px = (percent: number): PsdUnits => ({
    units: 'Pixels',
    value: Math.round(percent * unitOf(file) * 100) / 100,
  });
  const shadow = (each: ShadowStyle): PsdShadow => ({
    ...shown(each.opacity, each.color),
    angle: each.angle,
    distance: px(each.distance),
    size: px(each.size),
    choke: { units: 'Pixels', value: each.spread },
    useGlobalLight: false,
  });
  const glow = (each: GlowStyle): PsdGlow => ({
    ...shown(each.opacity, each.color),
    size: px(each.size),
    choke: { units: 'Pixels', value: each.spread },
  });
  const { dropShadow, innerShadow, outerGlow, innerGlow, stroke } = style;
  const { gradientOverlay, satin, bevel } = style;
  const overlay = style.colorOverlay;
  const gradientOf = (
    each: NonNullable<typeof gradientOverlay>,
  ): PsdGradientOverlay => ({
    present: true,
    showInDialog: true,
    enabled: true,
    blendMode: blendToPsd(each.blend),
    opacity: each.opacity / 100,
    type: each.style,
    angle: each.angle,
    scale: each.scale,
    reverse: each.reverse,
    align: true,
    gradient: {
      name: 'Custom',
      type: 'solid',
      colorStops: [
        { color: colorToPsd(each.from), location: 0, midpoint: 50 },
        { color: colorToPsd(each.to), location: 4096, midpoint: 50 },
      ],
      opacityStops: [
        { opacity: 1, location: 0, midpoint: 50 },
        { opacity: 1, location: 4096, midpoint: 50 },
      ],
    },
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
    useGlobalLight: false,
    highlightBlendMode: 'screen',
    highlightColor: colorToPsd(each.highlightColor),
    highlightOpacity: each.highlightOpacity / 100,
    shadowBlendMode: 'multiply',
    shadowColor: colorToPsd(each.shadowColor),
    shadowOpacity: each.shadowOpacity / 100,
  });
  return {
    ...(gradientOverlay && { gradientOverlay: [gradientOf(gradientOverlay)] }),
    ...(satin && {
      satin: {
        ...shown(satin.opacity, satin.color),
        blendMode: blendToPsd(satin.blend),
        angle: satin.angle,
        distance: px(satin.distance),
        size: px(satin.size),
        invert: satin.invert,
      },
    }),
    ...(bevel && { bevel: bevelOf(bevel) }),
    ...(dropShadow && { dropShadow: [shadow(dropShadow)] }),
    ...(innerShadow && { innerShadow: [shadow(innerShadow)] }),
    ...(outerGlow && { outerGlow: glow(outerGlow) }),
    ...(innerGlow && { innerGlow: { ...glow(innerGlow), source: 'edge' } }),
    ...(stroke && {
      stroke: [
        {
          ...shown(stroke.opacity, stroke.color),
          size: px(stroke.width),
          position: stroke.position,
          fillType: 'color',
        },
      ],
    }),
    ...(overlay && {
      solidFill: [
        {
          ...shown(overlay.opacity, overlay.color),
          blendMode: blendToPsd(overlay.blend),
        },
      ],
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
