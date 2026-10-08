import {
  type FormValues,
  type GlowStyle,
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
  type PsdEffects,
  type PsdGlow,
  type PsdShadow,
  type PsdUnits,
} from './psd';

/*
 * A layer's style and Photoshop's layer effects, both ways: the drop
 * shadow, inner shadow, outer and inner glow, stroke and color overlay
 * (solid fill). Lengths are pixels of the file there and % of its shorter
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
  if (
    on(effects.bevel) ||
    on(effects.satin) ||
    on(effects.patternOverlay) ||
    (effects.gradientOverlay ?? []).some((each) => each.enabled !== false)
  ) {
    skip('bevels, satin, and gradient and pattern overlays');
  }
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
  const overlay = style.colorOverlay;
  return {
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
