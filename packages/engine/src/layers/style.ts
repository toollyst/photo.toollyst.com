import { normalizeProps, prop } from '../schema';
import { BLEND_MODES } from './define';

/*
 * Layer styles (Photoshop's layer effects): a drop shadow, an outer glow,
 * an inner shadow, an inner glow, a stroke and a color overlay, drawn from
 * what a layer draws (its alpha). A layer (board) has them now; any layer
 * could take the same props. Every effect starts off, and a layer with
 * none on costs nothing. Sizes are % of the picture's shorter side, so a
 * preview matches the result. The props start with `style` so they never
 * meet a layer's own.
 */

const on =
  (key: string) =>
  (values: Record<string, unknown>): boolean =>
    values[key] === true;

const percent = (
  label: string,
  hint: string,
  defaultValue: number,
  max: number,
  visible: (values: Record<string, unknown>) => boolean,
) =>
  prop.number({
    label,
    hint,
    default: defaultValue,
    min: 0,
    max,
    of: 'short',
    step: 0.1,
    unit: '%',
    slider: true,
    visible,
  });

const opacity = (
  label: string,
  defaultValue: number,
  visible: (values: Record<string, unknown>) => boolean,
) =>
  prop.number({
    label,
    default: defaultValue,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible,
  });

const angle = (
  label: string,
  visible: (values: Record<string, unknown>) => boolean,
) =>
  prop.number({
    label,
    hint: 'Where the light comes from: 120° is the top left, so the shadow falls down and to the right.',
    default: 120,
    min: -180,
    max: 180,
    unit: '°',
    slider: true,
    visible,
  });

const spread = (
  label: string,
  visible: (values: Record<string, unknown>) => boolean,
) =>
  prop.number({
    label,
    hint: 'How much of the size is solid before it fades.',
    default: 0,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible,
  });

const SIZE_HINT = 'How far it fades out, as % of the picture’s shorter side.';
const DISTANCE_HINT =
  'How far it is set off, as % of the picture’s shorter side.';

const shadow = on('styleShadow');
const glow = on('styleGlow');
const innerShadow = on('styleInnerShadow');
const innerGlow = on('styleInnerGlow');
const stroke = on('styleStroke');
const overlay = on('styleOverlay');

export const STYLE_PROPS = {
  styleShadow: prop.boolean({
    label: 'Drop shadow',
    hint: 'A shadow under what is on this layer.',
    default: false,
  }),
  styleShadowColor: prop.color({
    label: 'Shadow color',
    default: '#000000',
    visible: shadow,
  }),
  styleShadowOpacity: opacity('Shadow opacity', 60, shadow),
  styleShadowAngle: angle('Shadow angle', shadow),
  styleShadowDistance: percent('Shadow distance', DISTANCE_HINT, 1, 20, shadow),
  styleShadowSize: percent('Shadow size', SIZE_HINT, 1.5, 20, shadow),
  styleShadowSpread: spread('Shadow spread', shadow),

  styleGlow: prop.boolean({
    label: 'Outer glow',
    hint: 'A soft light around what is on this layer.',
    default: false,
  }),
  styleGlowColor: prop.color({
    label: 'Outer glow color',
    default: '#ffffbe',
    visible: glow,
  }),
  styleGlowOpacity: opacity('Outer glow opacity', 75, glow),
  styleGlowSize: percent('Outer glow size', SIZE_HINT, 2, 20, glow),
  styleGlowSpread: spread('Outer glow spread', glow),

  styleInnerShadow: prop.boolean({
    label: 'Inner shadow',
    hint: 'A shadow inside the edges, as if cut into the picture.',
    default: false,
  }),
  styleInnerShadowColor: prop.color({
    label: 'Inner shadow color',
    default: '#000000',
    visible: innerShadow,
  }),
  styleInnerShadowOpacity: opacity('Inner shadow opacity', 75, innerShadow),
  styleInnerShadowAngle: angle('Inner shadow angle', innerShadow),
  styleInnerShadowDistance: percent(
    'Inner shadow distance',
    DISTANCE_HINT,
    0.5,
    20,
    innerShadow,
  ),
  styleInnerShadowSize: percent(
    'Inner shadow size',
    SIZE_HINT,
    1,
    20,
    innerShadow,
  ),

  styleInnerGlow: prop.boolean({
    label: 'Inner glow',
    hint: 'A soft light inside the edges.',
    default: false,
  }),
  styleInnerGlowColor: prop.color({
    label: 'Inner glow color',
    default: '#ffffbe',
    visible: innerGlow,
  }),
  styleInnerGlowOpacity: opacity('Inner glow opacity', 75, innerGlow),
  styleInnerGlowSize: percent('Inner glow size', SIZE_HINT, 1.5, 20, innerGlow),

  styleStroke: prop.boolean({
    label: 'Stroke',
    hint: 'A line along the edges of what is on this layer.',
    default: false,
  }),
  styleStrokeColor: prop.color({
    label: 'Stroke color',
    default: '#000000',
    visible: stroke,
  }),
  styleStrokeWidth: percent(
    'Stroke width',
    'A share of the shorter side of the image.',
    0.6,
    10,
    stroke,
  ),
  styleStrokePosition: prop.select({
    label: 'Stroke position',
    default: 'outside',
    options: [
      { value: 'outside', label: 'Outside' },
      { value: 'inside', label: 'Inside' },
      { value: 'center', label: 'Center' },
    ],
    visible: stroke,
  }),
  styleStrokeOpacity: opacity('Stroke opacity', 100, stroke),

  styleOverlay: prop.boolean({
    label: 'Color overlay',
    hint: 'Paints what is on this layer one color.',
    default: false,
  }),
  styleOverlayColor: prop.color({
    label: 'Overlay color',
    default: '#ff0000',
    visible: overlay,
  }),
  styleOverlayOpacity: opacity('Overlay opacity', 100, overlay),
  styleOverlayBlend: prop.select({
    label: 'Overlay blend',
    default: 'source-over',
    options: BLEND_MODES,
    visible: overlay,
  }),
};

/** The props that switch each effect on: the rest are their details. */
export const STYLE_SWITCHES = [
  'styleShadow',
  'styleGlow',
  'styleInnerShadow',
  'styleInnerGlow',
  'styleStroke',
  'styleOverlay',
] as const;

/** A shadow, outer or inner. Lengths in % of the picture's shorter side. */
export type ShadowStyle = {
  color: string;
  /** 0–100. */
  opacity: number;
  /** Degrees the light comes from, counterclockwise from the right. */
  angle: number;
  distance: number;
  size: number;
  /** 0–100: how much of the size is solid. */
  spread: number;
};

export type GlowStyle = Pick<
  ShadowStyle,
  'color' | 'opacity' | 'size' | 'spread'
>;

export type StrokePosition = 'outside' | 'inside' | 'center';

export type StrokeStyle = {
  color: string;
  opacity: number;
  width: number;
  position: StrokePosition;
};

export type OverlayStyle = { color: string; opacity: number; blend: string };

/** The effects that are on, each with its settings. */
export type LayerStyle = {
  dropShadow?: ShadowStyle;
  outerGlow?: GlowStyle;
  innerShadow?: ShadowStyle;
  innerGlow?: GlowStyle;
  stroke?: StrokeStyle;
  colorOverlay?: OverlayStyle;
};

/**
 * The effects a layer's values switch on (stored values or a layer's
 * props, missing ones at their defaults); null when none is, or every one
 * on is fully see-through.
 */
export function layerStyle(values: Record<string, unknown>): LayerStyle | null {
  const v = normalizeProps(STYLE_PROPS, values);
  const style: LayerStyle = {};
  if (v.styleShadow && v.styleShadowOpacity > 0) {
    style.dropShadow = {
      color: v.styleShadowColor,
      opacity: v.styleShadowOpacity,
      angle: v.styleShadowAngle,
      distance: v.styleShadowDistance,
      size: v.styleShadowSize,
      spread: v.styleShadowSpread,
    };
  }
  if (v.styleGlow && v.styleGlowOpacity > 0) {
    style.outerGlow = {
      color: v.styleGlowColor,
      opacity: v.styleGlowOpacity,
      size: v.styleGlowSize,
      spread: v.styleGlowSpread,
    };
  }
  if (v.styleInnerShadow && v.styleInnerShadowOpacity > 0) {
    style.innerShadow = {
      color: v.styleInnerShadowColor,
      opacity: v.styleInnerShadowOpacity,
      angle: v.styleInnerShadowAngle,
      distance: v.styleInnerShadowDistance,
      size: v.styleInnerShadowSize,
      spread: 0,
    };
  }
  if (v.styleInnerGlow && v.styleInnerGlowOpacity > 0) {
    style.innerGlow = {
      color: v.styleInnerGlowColor,
      opacity: v.styleInnerGlowOpacity,
      size: v.styleInnerGlowSize,
      spread: 0,
    };
  }
  if (v.styleStroke && v.styleStrokeOpacity > 0 && v.styleStrokeWidth > 0) {
    style.stroke = {
      color: v.styleStrokeColor,
      opacity: v.styleStrokeOpacity,
      width: v.styleStrokeWidth,
      position: v.styleStrokePosition,
    };
  }
  if (v.styleOverlay && v.styleOverlayOpacity > 0) {
    style.colorOverlay = {
      color: v.styleOverlayColor,
      opacity: v.styleOverlayOpacity,
      blend: v.styleOverlayBlend,
    };
  }
  return Object.keys(style).length ? style : null;
}

/** Whether a layer's values switch on any effect that shows. */
export const isStyled = (values: Record<string, unknown>) =>
  layerStyle(values) !== null;

/**
 * The values that turn every effect off: what a layer's own pixels are
 * drawn with when its style goes into a file that draws it (Photoshop).
 */
export const STYLE_OFF: Record<(typeof STYLE_SWITCHES)[number], false> = {
  styleShadow: false,
  styleGlow: false,
  styleInnerShadow: false,
  styleInnerGlow: false,
  styleStroke: false,
  styleOverlay: false,
};

/**
 * A layer style's values from the effects: the switches of those given
 * on, their settings, and every other effect off.
 */
export function styleValues(style: LayerStyle): Record<string, unknown> {
  const {
    dropShadow,
    outerGlow,
    innerShadow,
    innerGlow,
    stroke,
    colorOverlay,
  } = style;
  return {
    ...STYLE_OFF,
    ...(dropShadow && {
      styleShadow: true,
      styleShadowColor: dropShadow.color,
      styleShadowOpacity: dropShadow.opacity,
      styleShadowAngle: dropShadow.angle,
      styleShadowDistance: dropShadow.distance,
      styleShadowSize: dropShadow.size,
      styleShadowSpread: dropShadow.spread,
    }),
    ...(outerGlow && {
      styleGlow: true,
      styleGlowColor: outerGlow.color,
      styleGlowOpacity: outerGlow.opacity,
      styleGlowSize: outerGlow.size,
      styleGlowSpread: outerGlow.spread,
    }),
    ...(innerShadow && {
      styleInnerShadow: true,
      styleInnerShadowColor: innerShadow.color,
      styleInnerShadowOpacity: innerShadow.opacity,
      styleInnerShadowAngle: innerShadow.angle,
      styleInnerShadowDistance: innerShadow.distance,
      styleInnerShadowSize: innerShadow.size,
    }),
    ...(innerGlow && {
      styleInnerGlow: true,
      styleInnerGlowColor: innerGlow.color,
      styleInnerGlowOpacity: innerGlow.opacity,
      styleInnerGlowSize: innerGlow.size,
    }),
    ...(stroke && {
      styleStroke: true,
      styleStrokeColor: stroke.color,
      styleStrokeOpacity: stroke.opacity,
      styleStrokeWidth: stroke.width,
      styleStrokePosition: stroke.position,
    }),
    ...(colorOverlay && {
      styleOverlay: true,
      styleOverlayColor: colorOverlay.color,
      styleOverlayOpacity: colorOverlay.opacity,
      styleOverlayBlend: colorOverlay.blend,
    }),
  };
}
