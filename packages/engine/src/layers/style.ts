import {
  BLEND_IF_CHANNELS,
  type BlendIf,
  type BlendIfChannel,
  isFullRange,
} from '../core/color/blend-if';
import type { NoiseGradient } from '../core/paint/noise-gradient';
import {
  type ColorStop,
  type GradientStop,
  gradientStops,
  stopsAsEnds,
} from '../core/paint/paint-geometry';
import type { PatternName } from '../core/paint/pattern';
import {
  normalizeProps,
  type PropSchema,
  type PropSet,
  type PropSpec,
  type PropsOf,
  prop,
} from '../schema';
import type {
  BevelKind,
  BevelStyle,
  BevelTechnique,
  SatinStyle,
} from '../style/bevel';
import { CONTOURS } from '../style/contour';
import { CANVAS_BLEND_MODES } from './define';
import {
  betweenOf,
  gradientTypeOf,
  noiseGradientOf,
  noiseGradientValues,
  prefixedNoiseProps,
} from './noise-gradient';
import { DIAL, UPRIGHT } from './on-picture';
import { PATTERN_OPTIONS } from './pattern/spec';

/*
 * Layer styles (Photoshop's layer effects): a drop shadow, an outer glow,
 * an inner shadow, an inner glow, a stroke, bevel & emboss, satin, and a
 * color, a gradient and a pattern overlay, drawn from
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

/** Photoshop's Layer Style lengths, the most of each, in pixels (RT-180). */
const PHOTOSHOP_PX = {
  /** Drop Shadow's and Inner Shadow's Distance. */
  distance: 30_000,
  /** Every Size, Satin's Distance and Stroke's Size. */
  size: 250,
  /** Bevel & Emboss's Soften. */
  soften: 16,
} as const;

/**
 * A length, % of the shorter side: Photoshop's most (`px`) is reached on a
 * 1080 px side, and on any larger one; the slider ends at `slider`.
 */
const percent = (
  label: string,
  hint: string,
  defaultValue: number,
  slider: number,
  visible: (values: Record<string, unknown>) => boolean,
  px: keyof typeof PHOTOSHOP_PX = 'size',
) =>
  prop.number({
    label,
    hint,
    default: defaultValue,
    min: 0,
    max: Math.max(slider, Math.ceil(PHOTOSHOP_PX[px] / 10.8)),
    sliderMax: slider,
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
    heading: DIAL,
    visible,
  });

/** Ties an effect's light to the document's (Photoshop's Use Global Light). */
const globalLight = (visible: (values: Record<string, unknown>) => boolean) =>
  prop.boolean({
    label: 'Use global light',
    hint: 'Its light comes from where every layer’s does: changing one changes them all.',
    default: false,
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

/** How an effect mixes with what is under it. */
const blendOf = (
  label: string,
  defaultValue: string,
  visible: (values: Record<string, unknown>) => boolean,
) =>
  prop.select({
    label,
    default: defaultValue,
    options: CANVAS_BLEND_MODES,
    visible,
  });

const CONTOUR_LABELS: Record<(typeof CONTOURS)[number], string> = {
  linear: 'Linear',
  cone: 'Cone',
  'cone-inverted': 'Cone inverted',
  gaussian: 'Gaussian',
  'half-round': 'Half round',
  ring: 'Ring',
  'ring-double': 'Double ring',
  'rolling-slope': 'Rolling slope',
  'rounded-steps': 'Rounded steps',
  sawtooth: 'Sawtooth',
  'cove-deep': 'Deep cove',
  'cove-shallow': 'Shallow cove',
};

/** A contour the effect's fade goes through (Photoshop's presets). */
const contourOf = (
  label: string,
  visible: (values: Record<string, unknown>) => boolean,
) =>
  prop.select({
    label,
    hint: 'The shape of its fade: Linear as it is; the others ring, round or step it.',
    default: 'linear',
    options: CONTOURS.map((value) => ({
      value,
      label: CONTOUR_LABELS[value],
    })),
    visible,
  });

/** Specks of an effect left out (Photoshop's Noise), 0–100 %. */
const noiseOf = (
  label: string,
  visible: (values: Record<string, unknown>) => boolean,
) =>
  prop.number({
    label,
    hint: 'Specks of it left out, for a grainy look.',
    default: 0,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible,
  });

type Visible = (values: Record<string, unknown>) => boolean;

/** A glow's color, or a gradient out from the edge (Photoshop's glow gradient). */
const glowFillOf = (label: string, visible: Visible) =>
  prop.select({
    label,
    hint: 'One color, or a gradient from its color at the edge out to the end color.',
    default: 'color',
    options: [
      { value: 'color', label: 'Color' },
      { value: 'gradient', label: 'Gradient' },
    ],
    visible,
  });

/** A glow gradient's far end. */
const glowEndOf = (label: string, visible: Visible) =>
  prop.color({ label, default: 'transparent', alpha: true, visible });

/** A glow gradient's colors between its ends. */
const glowStopsOf = (
  label: string,
  ends: readonly [string, string],
  visible: Visible,
) =>
  prop.stops({
    label,
    hint: 'Colors between the glow’s color and its end color, each at its place out from the edge.',
    default: [],
    ends,
    visible,
  });

/** Which part of the glow its contour shapes (Photoshop's Range). */
const rangeOf = (label: string, visible: Visible) =>
  prop.number({
    label,
    hint: 'Lower keeps the glow strong further out and fades it late; higher spreads the fade, softer and fainter.',
    default: 50,
    min: 1,
    max: 100,
    unit: '%',
    slider: true,
    visible,
  });

/** How a glow gradient's colors are scattered (Photoshop's Jitter). */
const jitterOf = (label: string, visible: Visible) =>
  prop.number({
    label,
    hint: 'Scatters the gradient’s colors pixel by pixel.',
    default: 0,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible,
  });

/** How a glow fades (Photoshop's Technique). */
const techniqueOf = (
  label: string,
  visible: (values: Record<string, unknown>) => boolean,
) =>
  prop.select({
    label,
    hint: 'Softer fades it smoothly; Precise keeps to the edges, corners and all, for neon and hard light.',
    default: 'softer',
    options: [
      { value: 'softer', label: 'Softer' },
      { value: 'precise', label: 'Precise' },
    ],
    visible,
  });

const SIZE_HINT = 'How far it fades out, as % of the picture’s shorter side.';
const DISTANCE_HINT =
  'How far it is set off, as % of the picture’s shorter side.';

const shadow = on('styleShadow');
const glow = on('styleGlow');
const innerShadow = on('styleInnerShadow');
const innerGlow = on('styleInnerGlow');
const glowGradient = (values: Record<string, unknown>) =>
  glow(values) && values.styleGlowFill === 'gradient';
const innerGlowGradient = (values: Record<string, unknown>) =>
  innerGlow(values) && values.styleInnerGlowFill === 'gradient';
const stroke = on('styleStroke');
const overlay = on('styleOverlay');
const bevel = on('styleBevel');
const satin = on('styleSatin');
const gradient = on('styleGradient');
const gradientNoise = (values: Record<string, unknown>) =>
  gradient(values) && values.styleGradientType === 'noise';
const gradientSolid = (values: Record<string, unknown>) =>
  gradient(values) && values.styleGradientType !== 'noise';
const pattern = on('stylePattern');
const patternPicture = (values: Record<string, unknown>) =>
  pattern(values) && values.stylePatternName === 'image';
const patternDrawn = (values: Record<string, unknown>) =>
  pattern(values) && values.stylePatternName !== 'image';
/** The patterns an effect repeats: the built-in ones, or a picture. */
const PICTURE_PATTERNS = [
  ...PATTERN_OPTIONS,
  { value: 'image', label: 'Picture' },
];
/** How wide one repeat may be: a picture's may be wider than the photo. */
const REPEAT_SIZE = {
  min: 0.01,
  max: 1000,
  sliderMin: 0.5,
  sliderMax: 100,
  step: 0.1,
  unit: '%',
  slider: true,
} as const;
/** How far a pattern is moved from the picture's corner. */
const patternMove = (
  way: 'across' | 'down',
  visible: (values: Record<string, unknown>) => boolean,
) =>
  prop.number({
    label: way === 'across' ? 'Shift across' : 'Shift down',
    hint: 'Moves the pattern, as % of one repeat.',
    default: 0,
    min: -100,
    max: 100,
    unit: '%',
    slider: true,
    visible,
  });
const blendIf = on('styleBlendIf');
const strokeFill =
  (fill: string) =>
  (values: Record<string, unknown>): boolean =>
    stroke(values) && values.styleStrokeFill === fill;
const strokePicture = (values: Record<string, unknown>) =>
  strokeFill('pattern')(values) && values.styleStrokePattern === 'image';

const strokeSolid = (values: Record<string, unknown>) =>
  strokeFill('gradient')(values) && values.styleStrokeGradientType !== 'noise';

/** How far a gradient's middle is moved, a share of what it is drawn over. */
const gradientMove = (
  way: 'across' | 'down',
  visible: (values: Record<string, unknown>) => boolean,
  /** Of the one across: the one down. */
  shift?: { down: string },
) =>
  prop.number({
    label: way === 'across' ? 'Gradient moved across' : 'Gradient moved down',
    hint: 'How far from the middle of what is drawn the gradient’s middle is.',
    default: 0,
    min: -100,
    max: 100,
    unit: '%',
    slider: true,
    ...(shift ? { shift } : {}),
    visible,
  });

/** How a gradient in a style runs. */
const GRADIENT_STYLES = [
  { value: 'linear', label: 'Linear' },
  { value: 'radial', label: 'Radial' },
  { value: 'reflected', label: 'Reflected' },
  { value: 'angle', label: 'Angle' },
  { value: 'diamond', label: 'Diamond' },
];

/** One end of a Blend If range, 0–255. */
const level = (label: string, defaultValue: number, hint?: string) =>
  prop.number({
    label,
    hint,
    default: defaultValue,
    min: 0,
    max: 255,
    slider: true,
    visible: blendIf,
  });

const EFFECT_PROPS = {
  styleFill: prop.number({
    label: 'Fill opacity',
    hint: 'How much of what is on this layer shows, its effects left as they are (Photoshop’s Fill).',
    default: 100,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
  }),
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
  styleShadowGlobal: globalLight(shadow),
  styleShadowDistance: percent(
    'Shadow distance',
    DISTANCE_HINT,
    1,
    20,
    shadow,
    'distance',
  ),
  styleShadowSize: percent('Shadow size', SIZE_HINT, 1.5, 20, shadow),
  styleShadowSpread: spread('Shadow spread', shadow),
  styleShadowBlend: blendOf('Shadow blend', 'multiply', shadow),
  styleShadowContour: contourOf('Shadow contour', shadow),
  styleShadowNoise: noiseOf('Shadow noise', shadow),
  styleShadowKnockout: prop.boolean({
    label: 'Layer knocks out shadow',
    hint: 'No shadow shows through what is on this layer, when its Fill lets it.',
    default: true,
    visible: shadow,
  }),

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
  styleGlowBlend: blendOf('Outer glow blend', 'screen', glow),
  styleGlowContour: contourOf('Outer glow contour', glow),
  styleGlowTechnique: techniqueOf('Outer glow technique', glow),
  styleGlowNoise: noiseOf('Outer glow noise', glow),
  styleGlowFill: glowFillOf('Outer glow fill', glow),
  styleGlowColorEnd: glowEndOf('Outer glow end color', glowGradient),
  styleGlowStops: glowStopsOf(
    'Outer glow gradient colors',
    ['styleGlowColor', 'styleGlowColorEnd'],
    glowGradient,
  ),
  styleGlowRange: rangeOf('Outer glow range', glow),
  styleGlowJitter: jitterOf('Outer glow jitter', glowGradient),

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
  styleInnerShadowGlobal: globalLight(innerShadow),
  styleInnerShadowDistance: percent(
    'Inner shadow distance',
    DISTANCE_HINT,
    0.5,
    20,
    innerShadow,
    'distance',
  ),
  styleInnerShadowSize: percent(
    'Inner shadow size',
    SIZE_HINT,
    1,
    20,
    innerShadow,
  ),
  styleInnerShadowChoke: spread('Inner shadow choke', innerShadow),
  styleInnerShadowBlend: blendOf('Inner shadow blend', 'multiply', innerShadow),
  styleInnerShadowContour: contourOf('Inner shadow contour', innerShadow),
  styleInnerShadowNoise: noiseOf('Inner shadow noise', innerShadow),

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
  styleInnerGlowSource: prop.select({
    label: 'Inner glow source',
    hint: 'Edge glows in from the edges; Center glows out from the middle.',
    default: 'edge',
    options: [
      { value: 'edge', label: 'Edge' },
      { value: 'center', label: 'Center' },
    ],
    visible: innerGlow,
  }),
  styleInnerGlowChoke: spread('Inner glow choke', innerGlow),
  styleInnerGlowBlend: blendOf('Inner glow blend', 'screen', innerGlow),
  styleInnerGlowContour: contourOf('Inner glow contour', innerGlow),
  styleInnerGlowTechnique: techniqueOf('Inner glow technique', innerGlow),
  styleInnerGlowNoise: noiseOf('Inner glow noise', innerGlow),
  styleInnerGlowFill: glowFillOf('Inner glow fill', innerGlow),
  styleInnerGlowColorEnd: glowEndOf('Inner glow end color', innerGlowGradient),
  styleInnerGlowStops: glowStopsOf(
    'Inner glow gradient colors',
    ['styleInnerGlowColor', 'styleInnerGlowColorEnd'],
    innerGlowGradient,
  ),
  styleInnerGlowRange: rangeOf('Inner glow range', innerGlow),
  styleInnerGlowJitter: jitterOf('Inner glow jitter', innerGlowGradient),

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
  styleStrokeBlend: blendOf('Stroke blend', 'source-over', stroke),
  styleStrokeFill: prop.select({
    label: 'Stroke fill',
    default: 'color',
    options: [
      { value: 'color', label: 'Color' },
      { value: 'gradient', label: 'Gradient' },
      { value: 'pattern', label: 'Pattern' },
    ],
    visible: stroke,
  }),
  styleStrokeGradientType: gradientTypeOf(strokeFill('gradient')),
  styleStrokeGradientFrom: prop.color({
    label: 'Stroke gradient start',
    default: '#000000',
    alpha: true,
    visible: strokeSolid,
  }),
  styleStrokeGradientTo: prop.color({
    label: 'Stroke gradient end',
    default: '#ffffff',
    alpha: true,
    visible: strokeSolid,
  }),
  styleStrokeGradientStops: prop.stops({
    label: 'Stroke gradient colors',
    hint: 'Colors between the start and end colors, each at its place along the gradient.',
    default: [],
    ends: ['styleStrokeGradientFrom', 'styleStrokeGradientTo'],
    between: 'styleStrokeGradientBetween',
    visible: strokeSolid,
  }),
  styleStrokeGradientBetween: betweenOf(strokeSolid),
  ...prefixedNoiseProps(
    'styleStrokeGradient',
    (values) =>
      strokeFill('gradient')(values) &&
      values.styleStrokeGradientType === 'noise',
  ),
  styleStrokeGradientStyle: prop.select({
    label: 'Stroke gradient style',
    default: 'linear',
    options: GRADIENT_STYLES,
    visible: strokeFill('gradient'),
  }),
  styleStrokeGradientAngle: prop.number({
    heading: DIAL,
    label: 'Stroke gradient angle',
    default: 90,
    min: -180,
    max: 180,
    unit: '°',
    slider: true,
    visible: strokeFill('gradient'),
  }),
  styleStrokeGradientScale: prop.number({
    label: 'Stroke gradient scale',
    default: 100,
    min: 10,
    max: 150,
    unit: '%',
    slider: true,
    visible: strokeFill('gradient'),
  }),
  styleStrokeGradientReverse: prop.boolean({
    label: 'Reverse stroke gradient',
    default: false,
    visible: strokeFill('gradient'),
  }),
  styleStrokeGradientX: gradientMove('across', strokeFill('gradient'), {
    down: 'styleStrokeGradientY',
  }),
  styleStrokeGradientY: gradientMove('down', strokeFill('gradient')),
  styleStrokePattern: prop.select({
    label: 'Stroke pattern',
    hint: 'In the stroke color, or a picture.',
    default: 'diagonal',
    options: PICTURE_PATTERNS,
    visible: strokeFill('pattern'),
  }),
  styleStrokePatternImage: prop.asset({
    label: 'Stroke pattern picture',
    default: '',
    visible: strokePicture,
  }),
  styleStrokePatternBackground: prop.color({
    label: 'Stroke pattern background',
    default: '#ffffff',
    alpha: true,
    visible: (values) =>
      strokeFill('pattern')(values) && !strokePicture(values),
  }),
  styleStrokePatternSize: prop.number({
    of: 'short',
    label: 'Stroke pattern size',
    hint: 'How wide one repeat is, as % of the picture’s shorter side.',
    default: 2,
    ...REPEAT_SIZE,
    visible: strokeFill('pattern'),
  }),
  styleStrokePatternAngle: prop.number({
    heading: UPRIGHT,
    label: 'Stroke pattern angle',
    default: 0,
    min: -180,
    max: 180,
    unit: '°',
    slider: true,
    visible: strokeFill('pattern'),
  }),
  styleStrokePatternX: patternMove('across', strokeFill('pattern')),
  styleStrokePatternY: patternMove('down', strokeFill('pattern')),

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
    options: CANVAS_BLEND_MODES,
    visible: overlay,
  }),

  styleGradient: prop.boolean({
    label: 'Gradient overlay',
    hint: 'Paints what is on this layer with a gradient.',
    default: false,
  }),
  styleGradientType: gradientTypeOf(gradient),
  styleGradientFrom: prop.color({
    label: 'Gradient start',
    default: '#000000',
    alpha: true,
    visible: gradientSolid,
  }),
  styleGradientTo: prop.color({
    label: 'Gradient end',
    default: '#ffffff',
    alpha: true,
    visible: gradientSolid,
  }),
  styleGradientStops: prop.stops({
    label: 'Gradient colors',
    hint: 'Colors between the start and end colors, each at its place along the gradient.',
    default: [],
    ends: ['styleGradientFrom', 'styleGradientTo'],
    between: 'styleGradientBetween',
    visible: gradientSolid,
  }),
  styleGradientBetween: betweenOf(gradientSolid),
  ...prefixedNoiseProps('styleGradient', gradientNoise),
  styleGradientStyle: prop.select({
    label: 'Gradient style',
    default: 'linear',
    options: GRADIENT_STYLES,
    visible: gradient,
  }),
  styleGradientAngle: prop.number({
    heading: DIAL,
    label: 'Gradient angle',
    default: 90,
    min: -180,
    max: 180,
    unit: '°',
    slider: true,
    visible: gradient,
  }),
  styleGradientScale: prop.number({
    label: 'Gradient scale',
    default: 100,
    min: 10,
    max: 150,
    unit: '%',
    slider: true,
    visible: gradient,
  }),
  styleGradientReverse: prop.boolean({
    label: 'Reverse gradient',
    default: false,
    visible: gradient,
  }),
  styleGradientX: gradientMove('across', gradient, { down: 'styleGradientY' }),
  styleGradientY: gradientMove('down', gradient),
  styleGradientOpacity: opacity('Gradient opacity', 100, gradient),
  styleGradientBlend: prop.select({
    label: 'Gradient blend',
    default: 'source-over',
    options: CANVAS_BLEND_MODES,
    visible: gradient,
  }),

  stylePattern: prop.boolean({
    label: 'Pattern overlay',
    hint: 'Paints what is on this layer with a repeating pattern.',
    default: false,
  }),
  stylePatternName: prop.select({
    label: 'Pattern',
    default: 'dots',
    options: PICTURE_PATTERNS,
    visible: pattern,
  }),
  stylePatternImage: prop.asset({
    label: 'Pattern picture',
    default: '',
    visible: patternPicture,
  }),
  stylePatternColor: prop.color({
    label: 'Pattern color',
    default: '#000000',
    alpha: true,
    visible: patternDrawn,
  }),
  stylePatternBackground: prop.color({
    label: 'Pattern background',
    default: 'transparent',
    alpha: true,
    visible: patternDrawn,
  }),
  stylePatternSize: prop.number({
    of: 'short',
    label: 'Pattern size',
    hint: 'How wide one repeat is, as % of the picture’s shorter side.',
    default: 5,
    ...REPEAT_SIZE,
    visible: pattern,
  }),
  stylePatternAngle: prop.number({
    heading: UPRIGHT,
    label: 'Pattern angle',
    default: 0,
    min: -180,
    max: 180,
    unit: '°',
    slider: true,
    visible: pattern,
  }),
  stylePatternX: patternMove('across', pattern),
  stylePatternY: patternMove('down', pattern),
  stylePatternOpacity: opacity('Pattern opacity', 100, pattern),
  stylePatternBlend: prop.select({
    label: 'Pattern blend',
    default: 'source-over',
    options: CANVAS_BLEND_MODES,
    visible: pattern,
  }),

  styleSatin: prop.boolean({
    label: 'Satin',
    hint: 'A soft sheen inside, as folded cloth has.',
    default: false,
  }),
  styleSatinColor: prop.color({
    label: 'Satin color',
    default: '#000000',
    visible: satin,
  }),
  styleSatinOpacity: opacity('Satin opacity', 50, satin),
  styleSatinBlend: prop.select({
    label: 'Satin blend',
    default: 'multiply',
    options: CANVAS_BLEND_MODES,
    visible: satin,
  }),
  styleSatinAngle: prop.number({
    heading: { ...DIAL, same: 180 },
    label: 'Satin angle',
    default: 19,
    min: -180,
    max: 180,
    unit: '°',
    slider: true,
    visible: satin,
  }),
  styleSatinDistance: percent('Satin distance', DISTANCE_HINT, 2, 20, satin),
  styleSatinSize: percent('Satin size', SIZE_HINT, 2, 20, satin),
  styleSatinInvert: prop.boolean({
    label: 'Invert satin',
    default: true,
    visible: satin,
  }),
  styleSatinContour: contourOf('Satin contour', satin),

  styleBevel: prop.boolean({
    label: 'Bevel & emboss',
    hint: 'Raises what is on this layer, lit from one side.',
    default: false,
  }),
  styleBevelKind: prop.select({
    label: 'Bevel style',
    default: 'inner',
    options: [
      { value: 'inner', label: 'Inner bevel' },
      { value: 'outer', label: 'Outer bevel' },
      { value: 'emboss', label: 'Emboss' },
      { value: 'pillow', label: 'Pillow emboss' },
    ],
    visible: bevel,
  }),
  styleBevelTechnique: prop.select({
    label: 'Bevel technique',
    default: 'smooth',
    options: [
      { value: 'smooth', label: 'Smooth' },
      { value: 'chisel', label: 'Chisel' },
    ],
    visible: bevel,
  }),
  styleBevelDepth: prop.number({
    label: 'Bevel depth',
    hint: 'How steep the sides are.',
    default: 100,
    min: 1,
    max: 1000,
    unit: '%',
    slider: true,
    visible: bevel,
  }),
  styleBevelDown: prop.boolean({
    label: 'Sink',
    hint: 'Pressed in instead of raised.',
    default: false,
    visible: bevel,
  }),
  styleBevelSize: percent('Bevel size', SIZE_HINT, 1, 20, bevel),
  styleBevelSoften: percent(
    'Bevel soften',
    'Blurs the light and shade.',
    0,
    10,
    bevel,
    'soften',
  ),
  styleBevelAngle: angle('Light angle', bevel),
  styleBevelAltitude: prop.number({
    label: 'Light altitude',
    hint: 'How high the light is: low lights rake across, 90° is straight above.',
    default: 30,
    min: 0,
    max: 90,
    unit: '°',
    slider: true,
    visible: bevel,
  }),
  styleBevelGlobal: globalLight(bevel),
  styleBevelHighlight: prop.color({
    label: 'Highlight color',
    default: '#ffffff',
    visible: bevel,
  }),
  styleBevelHighlightOpacity: opacity('Highlight opacity', 75, bevel),
  styleBevelShadow: prop.color({
    label: 'Shade color',
    default: '#000000',
    visible: bevel,
  }),
  styleBevelShadowOpacity: opacity('Shade opacity', 75, bevel),
  styleBevelHighlightBlend: blendOf('Highlight blend', 'screen', bevel),
  styleBevelShadowBlend: blendOf('Shade blend', 'multiply', bevel),
  styleBevelContour: contourOf('Bevel contour', bevel),
  styleBevelGloss: contourOf('Gloss contour', bevel),

  styleKnockout: prop.select({
    label: 'Knockout',
    hint: 'Where this layer draws, the layers under it are cut away: Shallow to the bottom of the layer it is in, Deep to the photo. With Fill opacity at 0, a hole.',
    default: 'none',
    options: [
      { value: 'none', label: 'None' },
      { value: 'shallow', label: 'Shallow' },
      { value: 'deep', label: 'Deep' },
    ],
  }),
  styleInside: prop.boolean({
    label: 'Stay inside what is under it',
    hint: 'On another layer: painted only where what is under it there draws, edges and all, as Photoshop’s clipped layers are on their base.',
    default: false,
  }),
  styleBlendIf: prop.boolean({
    label: 'Blend if',
    hint: 'Shows this layer only where it, and what is under it, are within a range of brightness or of one color.',
    default: false,
  }),
  styleBlendIfChannel: prop.select({
    label: 'Blend if channel',
    default: 'gray',
    options: BLEND_IF_CHANNELS.map((value) => ({
      value,
      label:
        value === 'gray' ? 'Gray' : value[0].toUpperCase() + value.slice(1),
    })),
    visible: blendIf,
  }),
  styleBlendIfSelfBlack: level(
    'This layer black',
    0,
    'Below this, this layer is hidden; up to its fade it fades in.',
  ),
  styleBlendIfSelfBlackFade: level('This layer black fade', 0),
  styleBlendIfSelfWhiteFade: level('This layer white fade', 255),
  styleBlendIfSelfWhite: level(
    'This layer white',
    255,
    'Above this, this layer is hidden; from its fade it fades out.',
  ),
  styleBlendIfUnderBlack: level(
    'Underlying black',
    0,
    'Where what is under this layer is darker, this layer is hidden.',
  ),
  styleBlendIfUnderBlackFade: level('Underlying black fade', 0),
  styleBlendIfUnderWhiteFade: level('Underlying white fade', 255),
  styleBlendIfUnderWhite: level(
    'Underlying white',
    255,
    'Where what is under this layer is brighter, this layer is hidden.',
  ),
};

/** The switches of the effects, as they are listed: the rest of the values are their details. */
export const STYLE_SWITCHES = [
  'styleShadow',
  'styleGlow',
  'styleInnerShadow',
  'styleInnerGlow',
  'styleStroke',
  'styleOverlay',
  'styleGradient',
  'stylePattern',
  'styleSatin',
  'styleBevel',
] as const;

export type StyleEffect = (typeof STYLE_SWITCHES)[number];

/** The effects a layer can have several of, as many as are put on it (Photoshop: ten). */
export const MORE_EFFECTS = [
  'styleShadow',
  'styleInnerShadow',
  'styleStroke',
  'styleOverlay',
  'styleGradient',
] as const satisfies readonly StyleEffect[];

export type MoreEffect = (typeof MORE_EFFECTS)[number];

export const isMoreEffect = (effect: StyleEffect): effect is MoreEffect =>
  (MORE_EFFECTS as readonly string[]).includes(effect);

/** An effect that is on and not drawn, its settings kept (the eye in Photoshop's list). */
const hiddenProp = (effect: StyleEffect) =>
  prop.boolean({
    label: `Hide the ${EFFECT_PROPS[effect].label.toLowerCase()}`,
    default: false,
    visible: on(effect),
  });

const HIDING = {
  styleShadowHidden: hiddenProp('styleShadow'),
  styleGlowHidden: hiddenProp('styleGlow'),
  styleInnerShadowHidden: hiddenProp('styleInnerShadow'),
  styleInnerGlowHidden: hiddenProp('styleInnerGlow'),
  styleStrokeHidden: hiddenProp('styleStroke'),
  styleOverlayHidden: hiddenProp('styleOverlay'),
  styleGradientHidden: hiddenProp('styleGradient'),
  stylePatternHidden: hiddenProp('stylePattern'),
  styleSatinHidden: hiddenProp('styleSatin'),
  styleBevelHidden: hiddenProp('styleBevel'),
} satisfies Record<`${StyleEffect}Hidden`, PropSpec>;

/** An effect's own settings, by its switch: its hiding, and every value named after it. */
export const effectProps = (effect: StyleEffect): PropSchema =>
  Object.fromEntries(
    Object.entries({ ...EFFECT_PROPS, ...HIDING }).filter(
      ([key]) => key !== effect && key.startsWith(effect),
    ),
  );

export const STYLE_PROPS = {
  ...EFFECT_PROPS,
  ...HIDING,
  styleHidden: prop.boolean({
    label: 'Hide all effects',
    hint: 'Its effects are kept and not drawn.',
    default: false,
  }),
  styleScales: prop.boolean({
    label: 'Effects grow with the layer',
    hint: 'Made larger or smaller, the layer takes the lengths of its effects with it.',
    default: false,
    visible: (values) => STYLE_SWITCHES.some((effect) => values[effect]),
  }),
  styleMore: prop.sets({
    label: 'More effects',
    hint: 'More drop shadows, inner shadows, strokes, color and gradient overlays than one of each, under the layer’s own of that kind, the upper first.',
    default: [],
    of: Object.fromEntries(
      MORE_EFFECTS.map((effect) => [
        effect,
        { label: EFFECT_PROPS[effect].label, props: effectProps(effect) },
      ]),
    ),
  }),
} satisfies PropSchema;

/** A layer's Blend If (Blending Options), or null when it lets everything through. */
export function blendIfOf(values: Record<string, unknown>): BlendIf | null {
  const v = normalizeProps(STYLE_PROPS, values);
  if (!v.styleBlendIf) return null;
  const range = {
    self: {
      black: v.styleBlendIfSelfBlack,
      blackSplit: v.styleBlendIfSelfBlackFade,
      whiteSplit: v.styleBlendIfSelfWhiteFade,
      white: v.styleBlendIfSelfWhite,
    },
    under: {
      black: v.styleBlendIfUnderBlack,
      blackSplit: v.styleBlendIfUnderBlackFade,
      whiteSplit: v.styleBlendIfUnderWhiteFade,
      white: v.styleBlendIfUnderWhite,
    },
  };
  if (isFullRange(range.self) && isFullRange(range.under)) return null;
  return { channel: v.styleBlendIfChannel as BlendIfChannel, ...range };
}

/** How deep a layer cuts through the layers under it (Photoshop's Knockout), or null. */
export type Knockout = 'shallow' | 'deep';

/** An effect's noise, when it has any. */
const noisy = (noise: number) => (noise > 0 ? { noise } : {});

/** A glow's range, gradient and jitter as its style keeps them: only what is not the default. */
const glowExtras = (
  fill: string,
  from: string,
  end: string,
  stops: ColorStop[],
  range: number,
  jitter: number,
): Pick<GlowStyle, 'gradient' | 'range' | 'jitter'> => ({
  ...(range !== 50 ? { range } : {}),
  ...(fill === 'gradient'
    ? {
        gradient: gradientStops(from, stops, end),
        ...(jitter > 0 ? { jitter } : {}),
      }
    : {}),
});

/** A glow style's range, gradient and jitter as values (the keys' prefix `key`). */
const glowExtraValues = (key: string, glow: GlowStyle) => {
  const ends = glow.gradient ? stopsAsEnds(glow.gradient) : null;
  return {
    [`${key}Range`]: glow.range ?? 50,
    [`${key}Fill`]: ends ? 'gradient' : 'color',
    ...(ends
      ? {
          [`${key}Color`]: ends.from,
          [`${key}ColorEnd`]: ends.to,
          [`${key}Stops`]: ends.stops,
        }
      : {}),
    [`${key}Jitter`]: glow.jitter ?? 0,
  };
};

/** A layer's knockout, or null when it cuts nothing. */
export function knockoutOf(values: Record<string, unknown>): Knockout | null {
  const knockout = values.styleKnockout;
  return knockout === 'shallow' || knockout === 'deep' ? knockout : null;
}

/** A shadow, outer or inner. Lengths in % of the picture's shorter side. */
export type ShadowStyle = {
  color: string;
  /** 0–100. */
  opacity: number;
  /** Degrees the light comes from, counterclockwise from the right. */
  angle: number;
  distance: number;
  size: number;
  /** 0–100: how much of the size is solid (an inner shadow's choke). */
  spread: number;
  /** How it mixes with what is under it (a canvas blend). */
  blend: string;
  /** The contour its fade goes through (`style/contour.ts`). */
  contour: string;
  /** A drop shadow's: none shows through what is on the layer. */
  knockout?: boolean;
  /** Its light is the document's (Photoshop's Use Global Light). */
  global?: boolean;
  /** 0–100: specks of it left out. */
  noise?: number;
};

export type GlowStyle = Pick<
  ShadowStyle,
  'color' | 'opacity' | 'size' | 'spread' | 'blend' | 'contour' | 'noise'
> & {
  /** An inner glow's: in from the edges, or out from the middle. */
  source?: 'edge' | 'center';
  /** Fading by distance from the edges, not blurred (Photoshop's Precise). */
  precise?: boolean;
  /** 1–100, 50 when not given: the part of the glow its contour shapes (Photoshop's Range). */
  range?: number;
  /** Its colors out from the edge (0 at the edge) instead of `color`: Photoshop's glow gradient. */
  gradient?: GradientStop[];
  /** 0–100: the gradient's colors scattered pixel by pixel. */
  jitter?: number;
};

export type StrokePosition = 'outside' | 'inside' | 'center';

/** How a gradient is laid over what is drawn, from its middle out. */
type GradientLay = {
  /** How its colors are mixed (`Between`); `plain` when not said. */
  between?: string;
  /** Its middle moved by a share of what it is drawn over, % across and down. */
  x?: number;
  y?: number;
};

export type StrokeStyle = {
  color: string;
  opacity: number;
  width: number;
  position: StrokePosition;
  blend: string;
  /** A gradient across what is drawn, instead of the color. */
  gradient?: Pick<GradientStyle, 'from' | 'to' | 'stops' | 'style' | 'angle'> &
    Partial<Pick<GradientStyle, 'noise' | 'scale' | 'reverse'>> &
    GradientLay;
  /** A pattern in the color, instead of it. */
  pattern?: PatternLook;
};

export type OverlayStyle = { color: string; opacity: number; blend: string };

export type GradientStyle = GradientLay & {
  from: string;
  to: string;
  /** All its colors along it (`gradientStops`), when more than the two ends. */
  stops?: GradientStop[];
  /** A noise gradient instead of its colors. */
  noise?: NoiseGradient;
  style: 'linear' | 'radial' | 'reflected' | 'angle' | 'diamond';
  /** Degrees, counterclockwise from the right: 90 runs from the bottom up. */
  angle: number;
  /** 10–150 % of what it is drawn over. */
  scale: number;
  reverse: boolean;
  opacity: number;
  blend: string;
};

/** A pattern an effect repeats from the picture's corner: a built-in one over `background`, or a picture (the asset `image`). */
export type PatternLook = {
  pattern: PatternName | 'image';
  image?: string;
  background: string;
  /** How wide one repeat is, % of the picture's shorter side. */
  size: number;
  angle?: number;
  /** How far it is moved, % of one repeat across and down. */
  x?: number;
  y?: number;
};

/** A repeating pattern over the content. */
export type PatternStyle = PatternLook & {
  color: string;
  opacity: number;
  blend: string;
};

export type { BevelStyle, SatinStyle };

/** An effect as it is listed: `hidden`, only in `listedStyle`. */
type Listed<Effect> = Effect & { hidden?: boolean };

/**
 * The effects that are on, each with its settings; of those a layer can have
 * several of, the top one first.
 */
export type LayerStyle = {
  /** Fill opacity under 100: the content fades, its effects do not. */
  fill?: number;
  dropShadow?: Listed<ShadowStyle>[];
  outerGlow?: Listed<GlowStyle>;
  innerShadow?: Listed<ShadowStyle>[];
  innerGlow?: Listed<GlowStyle>;
  stroke?: Listed<StrokeStyle>[];
  colorOverlay?: Listed<OverlayStyle>[];
  gradientOverlay?: Listed<GradientStyle>[];
  patternOverlay?: Listed<PatternStyle>;
  satin?: Listed<SatinStyle>;
  bevel?: Listed<BevelStyle>;
  /** None of them is drawn; only in what is listed (`listedStyle`). */
  hidden?: boolean;
};

type StyleProps = PropsOf<typeof STYLE_PROPS>;

const shadowIn = (v: StyleProps): ShadowStyle | null =>
  v.styleShadowOpacity > 0
    ? {
        color: v.styleShadowColor,
        opacity: v.styleShadowOpacity,
        angle: v.styleShadowAngle,
        distance: v.styleShadowDistance,
        size: v.styleShadowSize,
        spread: v.styleShadowSpread,
        blend: v.styleShadowBlend,
        contour: v.styleShadowContour,
        knockout: v.styleShadowKnockout,
        ...noisy(v.styleShadowNoise),
        ...(v.styleShadowGlobal ? { global: true } : {}),
      }
    : null;

const innerShadowIn = (v: StyleProps): ShadowStyle | null =>
  v.styleInnerShadowOpacity > 0
    ? {
        color: v.styleInnerShadowColor,
        opacity: v.styleInnerShadowOpacity,
        angle: v.styleInnerShadowAngle,
        distance: v.styleInnerShadowDistance,
        size: v.styleInnerShadowSize,
        spread: v.styleInnerShadowChoke,
        blend: v.styleInnerShadowBlend,
        contour: v.styleInnerShadowContour,
        ...noisy(v.styleInnerShadowNoise),
        ...(v.styleInnerShadowGlobal ? { global: true } : {}),
      }
    : null;

/** How a gradient is laid, from the keys under `key`: only what is not the default. */
const layIn = (
  v: StyleProps,
  key: 'styleGradient' | 'styleStrokeGradient',
): GradientLay => ({
  ...(v[`${key}Between`] !== 'plain' && { between: v[`${key}Between`] }),
  ...(v[`${key}X`] !== 0 && { x: v[`${key}X`] }),
  ...(v[`${key}Y`] !== 0 && { y: v[`${key}Y`] }),
});

/** A gradient's noise, or its colors when there are more than its two ends. */
function colorsIn(
  v: StyleProps,
  key: 'styleGradient' | 'styleStrokeGradient',
): Pick<GradientStyle, 'noise' | 'stops'> {
  const noise = noiseGradientOf(v, key);
  if (noise) return { noise };
  const between = v[`${key}Stops`];
  return between.length
    ? { stops: gradientStops(v[`${key}From`], between, v[`${key}To`]) }
    : {};
}

/** A pattern by its settings, those that change nothing left out. */
const lookIn = (
  pattern: string,
  image: string,
  angle: number,
  x: number,
  y: number,
): Omit<PatternLook, 'background' | 'size'> => ({
  pattern: pattern as PatternLook['pattern'],
  ...(pattern === 'image' ? { image } : {}),
  ...(angle ? { angle } : {}),
  ...(x ? { x } : {}),
  ...(y ? { y } : {}),
});

const strokeIn = (v: StyleProps): StrokeStyle | null =>
  v.styleStrokeOpacity > 0 && v.styleStrokeWidth > 0
    ? {
        color: v.styleStrokeColor,
        opacity: v.styleStrokeOpacity,
        width: v.styleStrokeWidth,
        position: v.styleStrokePosition,
        blend: v.styleStrokeBlend,
        ...(v.styleStrokeFill === 'gradient'
          ? {
              gradient: {
                ...layIn(v, 'styleStrokeGradient'),
                from: v.styleStrokeGradientFrom,
                to: v.styleStrokeGradientTo,
                ...colorsIn(v, 'styleStrokeGradient'),
                style: v.styleStrokeGradientStyle as GradientStyle['style'],
                angle: v.styleStrokeGradientAngle,
                ...(v.styleStrokeGradientScale !== 100 && {
                  scale: v.styleStrokeGradientScale,
                }),
                ...(v.styleStrokeGradientReverse && { reverse: true }),
              },
            }
          : {}),
        ...(v.styleStrokeFill === 'pattern'
          ? {
              pattern: {
                ...lookIn(
                  v.styleStrokePattern,
                  v.styleStrokePatternImage,
                  v.styleStrokePatternAngle,
                  v.styleStrokePatternX,
                  v.styleStrokePatternY,
                ),
                background: v.styleStrokePatternBackground,
                size: v.styleStrokePatternSize,
              },
            }
          : {}),
      }
    : null;

const overlayIn = (v: StyleProps): OverlayStyle | null =>
  v.styleOverlayOpacity > 0
    ? {
        color: v.styleOverlayColor,
        opacity: v.styleOverlayOpacity,
        blend: v.styleOverlayBlend,
      }
    : null;

function gradientIn(v: StyleProps): GradientStyle | null {
  if (v.styleGradientOpacity <= 0) return null;
  return {
    ...layIn(v, 'styleGradient'),
    from: v.styleGradientFrom,
    to: v.styleGradientTo,
    ...colorsIn(v, 'styleGradient'),
    style: v.styleGradientStyle as GradientStyle['style'],
    angle: v.styleGradientAngle,
    scale: v.styleGradientScale,
    reverse: v.styleGradientReverse,
    opacity: v.styleGradientOpacity,
    blend: v.styleGradientBlend,
  };
}

/** What says that an effect is hidden, when it is. */
const hiding = (v: StyleProps, key: StyleEffect) =>
  v[`${key}Hidden`] ? { hidden: true } : {};

/**
 * Every effect of a kind a layer has several of, the top one first: that of
 * its own values, then those of `styleMore`.
 */
function every<S extends object>(
  v: StyleProps,
  key: MoreEffect,
  read: (props: StyleProps) => S | null,
): Listed<S>[] | undefined {
  const all = [
    ...(v[key] ? [v] : []),
    ...v.styleMore
      .filter((each) => each.of === key)
      .map(({ values }) => normalizeProps(STYLE_PROPS, values)),
  ].flatMap((props) => {
    const effect = read(props);
    return effect ? [{ ...effect, ...hiding(props, key) }] : [];
  });
  return all.length ? all : undefined;
}

/**
 * The effects a layer's values switch on, those hidden too, each said to be
 * (stored values or a layer's props, missing ones at their defaults).
 */
export function listedStyle(values: Record<string, unknown>): LayerStyle {
  const v = normalizeProps(STYLE_PROPS, values);
  const style: LayerStyle = {
    ...(v.styleFill < 100 ? { fill: v.styleFill } : {}),
    ...(v.styleHidden ? { hidden: true } : {}),
    dropShadow: every(v, 'styleShadow', shadowIn),
    innerShadow: every(v, 'styleInnerShadow', innerShadowIn),
    stroke: every(v, 'styleStroke', strokeIn),
    colorOverlay: every(v, 'styleOverlay', overlayIn),
    gradientOverlay: every(v, 'styleGradient', gradientIn),
  };
  if (v.styleGlow && v.styleGlowOpacity > 0) {
    style.outerGlow = {
      ...hiding(v, 'styleGlow'),
      color: v.styleGlowColor,
      opacity: v.styleGlowOpacity,
      size: v.styleGlowSize,
      spread: v.styleGlowSpread,
      blend: v.styleGlowBlend,
      contour: v.styleGlowContour,
      ...noisy(v.styleGlowNoise),
      ...(v.styleGlowTechnique === 'precise' ? { precise: true } : {}),
      ...glowExtras(
        v.styleGlowFill,
        v.styleGlowColor,
        v.styleGlowColorEnd,
        v.styleGlowStops,
        v.styleGlowRange,
        v.styleGlowJitter,
      ),
    };
  }
  if (v.styleInnerGlow && v.styleInnerGlowOpacity > 0) {
    style.innerGlow = {
      ...hiding(v, 'styleInnerGlow'),
      color: v.styleInnerGlowColor,
      opacity: v.styleInnerGlowOpacity,
      size: v.styleInnerGlowSize,
      spread: v.styleInnerGlowChoke,
      blend: v.styleInnerGlowBlend,
      contour: v.styleInnerGlowContour,
      source: v.styleInnerGlowSource === 'center' ? 'center' : 'edge',
      ...noisy(v.styleInnerGlowNoise),
      ...(v.styleInnerGlowTechnique === 'precise' ? { precise: true } : {}),
      ...glowExtras(
        v.styleInnerGlowFill,
        v.styleInnerGlowColor,
        v.styleInnerGlowColorEnd,
        v.styleInnerGlowStops,
        v.styleInnerGlowRange,
        v.styleInnerGlowJitter,
      ),
    };
  }
  if (v.stylePattern && v.stylePatternOpacity > 0) {
    style.patternOverlay = {
      ...hiding(v, 'stylePattern'),
      ...lookIn(
        v.stylePatternName,
        v.stylePatternImage,
        v.stylePatternAngle,
        v.stylePatternX,
        v.stylePatternY,
      ),
      color: v.stylePatternColor,
      background: v.stylePatternBackground,
      size: v.stylePatternSize,
      opacity: v.stylePatternOpacity,
      blend: v.stylePatternBlend,
    };
  }
  if (v.styleSatin && v.styleSatinOpacity > 0) {
    style.satin = {
      ...hiding(v, 'styleSatin'),
      color: v.styleSatinColor,
      opacity: v.styleSatinOpacity,
      blend: v.styleSatinBlend,
      angle: v.styleSatinAngle,
      distance: v.styleSatinDistance,
      size: v.styleSatinSize,
      invert: v.styleSatinInvert,
      ...(v.styleSatinContour !== 'linear'
        ? { contour: v.styleSatinContour }
        : {}),
    };
  }
  if (
    v.styleBevel &&
    v.styleBevelSize > 0 &&
    (v.styleBevelHighlightOpacity > 0 || v.styleBevelShadowOpacity > 0)
  ) {
    style.bevel = {
      ...hiding(v, 'styleBevel'),
      kind: v.styleBevelKind as BevelKind,
      technique: v.styleBevelTechnique as BevelTechnique,
      depth: v.styleBevelDepth,
      down: v.styleBevelDown,
      size: v.styleBevelSize,
      soften: v.styleBevelSoften,
      angle: v.styleBevelAngle,
      altitude: v.styleBevelAltitude,
      highlightColor: v.styleBevelHighlight,
      highlightOpacity: v.styleBevelHighlightOpacity,
      shadowColor: v.styleBevelShadow,
      shadowOpacity: v.styleBevelShadowOpacity,
      highlightBlend: v.styleBevelHighlightBlend,
      shadowBlend: v.styleBevelShadowBlend,
      contour: v.styleBevelContour,
      gloss: v.styleBevelGloss,
      ...(v.styleBevelGlobal ? { global: true } : {}),
    };
  }
  return style;
}

const shown = <Effect extends { hidden?: boolean }>(
  effects: Effect[] | undefined,
): Effect[] | undefined => {
  const seen = effects?.filter(({ hidden }) => !hidden);
  return seen?.length ? seen : undefined;
};

/**
 * What of a layer's values is drawn round and on what is on it: the effects
 * that are on and not hidden, and how it fades. Null when nothing is, or
 * every one on is fully see-through.
 */
export function layerStyle(values: Record<string, unknown>): LayerStyle | null {
  const { hidden, fill, ...effects } = listedStyle(values);
  const style: LayerStyle = fill === undefined ? {} : { fill };
  if (!hidden) {
    for (const [key, effect] of Object.entries(effects)) {
      const drawn = Array.isArray(effect)
        ? shown(effect as { hidden?: boolean }[])
        : effect?.hidden
          ? undefined
          : effect;
      if (drawn) Object.assign(style, { [key]: drawn });
    }
  }
  return Object.keys(style).length ? style : null;
}

/**
 * The values that turn every effect off: what a layer's own pixels are
 * drawn with when its style goes into a file that draws it (Photoshop).
 */
export const STYLE_OFF: Record<StyleEffect, false> & { styleMore: [] } = {
  styleMore: [],
  styleShadow: false,
  styleGlow: false,
  styleInnerShadow: false,
  styleInnerGlow: false,
  styleStroke: false,
  styleOverlay: false,
  styleGradient: false,
  stylePattern: false,
  styleSatin: false,
  styleBevel: false,
};

const SWITCHES = Object.keys(STYLE_OFF);

/** Whether a layer's values switch on any effect that shows. */
export function isStyled(values: Record<string, unknown>): boolean {
  const { styleFill } = values;
  // Most layers have none: told by the switches alone, a list asks it of every row.
  const plain =
    (styleFill === undefined || styleFill === 100) &&
    SWITCHES.every((key) => {
      const value = values[key];
      return !value || (Array.isArray(value) && !value.length);
    });
  return !plain && layerStyle(values) !== null;
}

const shadowValues = (dropShadow: ShadowStyle) => ({
  styleShadowColor: dropShadow.color,
  styleShadowOpacity: dropShadow.opacity,
  styleShadowAngle: dropShadow.angle,
  styleShadowDistance: dropShadow.distance,
  styleShadowSize: dropShadow.size,
  styleShadowSpread: dropShadow.spread,
  styleShadowBlend: dropShadow.blend,
  styleShadowContour: dropShadow.contour,
  styleShadowKnockout: dropShadow.knockout !== false,
  styleShadowNoise: dropShadow.noise ?? 0,
  styleShadowGlobal: dropShadow.global === true,
});

const innerShadowValues = (innerShadow: ShadowStyle) => ({
  styleInnerShadowColor: innerShadow.color,
  styleInnerShadowOpacity: innerShadow.opacity,
  styleInnerShadowAngle: innerShadow.angle,
  styleInnerShadowDistance: innerShadow.distance,
  styleInnerShadowSize: innerShadow.size,
  styleInnerShadowChoke: innerShadow.spread,
  styleInnerShadowBlend: innerShadow.blend,
  styleInnerShadowContour: innerShadow.contour,
  styleInnerShadowNoise: innerShadow.noise ?? 0,
  styleInnerShadowGlobal: innerShadow.global === true,
});

/** How a gradient is laid as values (the keys' prefix `key`). */
const layValues = ({ between, x, y }: GradientLay, key: string) => ({
  [`${key}Between`]: between ?? 'plain',
  [`${key}X`]: x ?? 0,
  [`${key}Y`]: y ?? 0,
});

/** The pictures (asset ids) a style's patterns repeat. */
export const stylePictureIds = ({
  stroke,
  patternOverlay,
}: LayerStyle): string[] => [
  ...new Set(
    [...(stroke ?? []).map(({ pattern }) => pattern), patternOverlay].flatMap(
      (look) => (look?.pattern === 'image' && look.image ? [look.image] : []),
    ),
  ),
];

const strokeValues = (stroke: StrokeStyle) => ({
  styleStrokeColor: stroke.color,
  styleStrokeOpacity: stroke.opacity,
  styleStrokeWidth: stroke.width,
  styleStrokePosition: stroke.position,
  styleStrokeBlend: stroke.blend,
  styleStrokeFill: stroke.gradient
    ? 'gradient'
    : stroke.pattern
      ? 'pattern'
      : 'color',
  ...(stroke.gradient && {
    styleStrokeGradientFrom: stroke.gradient.from,
    styleStrokeGradientTo: stroke.gradient.to,
    ...(stroke.gradient.stops && {
      styleStrokeGradientFrom: stopsAsEnds(stroke.gradient.stops).from,
      styleStrokeGradientTo: stopsAsEnds(stroke.gradient.stops).to,
      styleStrokeGradientStops: stopsAsEnds(stroke.gradient.stops).stops,
    }),
    styleStrokeGradientType: 'solid',
    ...(stroke.gradient.noise &&
      noiseGradientValues(stroke.gradient.noise, 'styleStrokeGradient')),
    styleStrokeGradientStyle: stroke.gradient.style,
    styleStrokeGradientAngle: stroke.gradient.angle,
    styleStrokeGradientScale: stroke.gradient.scale ?? 100,
    styleStrokeGradientReverse: stroke.gradient.reverse === true,
    ...layValues(stroke.gradient, 'styleStrokeGradient'),
  }),
  ...(stroke.pattern && {
    styleStrokePattern: stroke.pattern.pattern,
    styleStrokePatternBackground: stroke.pattern.background,
    styleStrokePatternSize: stroke.pattern.size,
    styleStrokePatternImage: stroke.pattern.image ?? '',
    styleStrokePatternAngle: stroke.pattern.angle ?? 0,
    styleStrokePatternX: stroke.pattern.x ?? 0,
    styleStrokePatternY: stroke.pattern.y ?? 0,
  }),
});

const overlayValues = (colorOverlay: OverlayStyle) => ({
  styleOverlayColor: colorOverlay.color,
  styleOverlayOpacity: colorOverlay.opacity,
  styleOverlayBlend: colorOverlay.blend,
});

const gradientValues = (gradientOverlay: GradientStyle) => ({
  styleGradientFrom: gradientOverlay.from,
  styleGradientTo: gradientOverlay.to,
  ...(gradientOverlay.stops && {
    styleGradientFrom: stopsAsEnds(gradientOverlay.stops).from,
    styleGradientTo: stopsAsEnds(gradientOverlay.stops).to,
    styleGradientStops: stopsAsEnds(gradientOverlay.stops).stops,
  }),
  ...(gradientOverlay.noise &&
    noiseGradientValues(gradientOverlay.noise, 'styleGradient')),
  ...layValues(gradientOverlay, 'styleGradient'),
  styleGradientStyle: gradientOverlay.style,
  styleGradientAngle: gradientOverlay.angle,
  styleGradientScale: gradientOverlay.scale,
  styleGradientReverse: gradientOverlay.reverse,
  styleGradientOpacity: gradientOverlay.opacity,
  styleGradientBlend: gradientOverlay.blend,
});

/** Several of an effect as values: the first is the layer's own, the others are `styleMore`'s. */
function severalValues<S extends object>(
  key: MoreEffect,
  effects: Listed<S>[] | undefined,
  write: (effect: S) => Record<string, unknown>,
): { own: Record<string, unknown>; more: PropSet[] } {
  const [first, ...rest] = (effects ?? []).map((each) => ({
    ...write(each),
    [`${key}Hidden`]: each.hidden === true,
  }));
  return {
    own: first ? { [key]: true, ...first } : {},
    more: rest.map((values) => ({ of: key, values })),
  };
}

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
    gradientOverlay,
    patternOverlay,
    satin,
    bevel,
  } = style;
  const shadows = severalValues('styleShadow', dropShadow, shadowValues);
  const inner = severalValues(
    'styleInnerShadow',
    innerShadow,
    innerShadowValues,
  );
  const strokes = severalValues('styleStroke', stroke, strokeValues);
  const overlays = severalValues('styleOverlay', colorOverlay, overlayValues);
  const gradients = severalValues(
    'styleGradient',
    gradientOverlay,
    gradientValues,
  );
  const several = [shadows, inner, strokes, overlays, gradients];
  return {
    ...STYLE_OFF,
    styleFill: style.fill ?? 100,
    styleHidden: style.hidden === true,
    ...Object.assign({}, ...several.map(({ own }) => own)),
    styleMore: several.flatMap(({ more }) => more),
    ...(outerGlow && {
      styleGlow: true,
      styleGlowHidden: outerGlow.hidden === true,
      styleGlowColor: outerGlow.color,
      styleGlowOpacity: outerGlow.opacity,
      styleGlowSize: outerGlow.size,
      styleGlowSpread: outerGlow.spread,
      styleGlowBlend: outerGlow.blend,
      styleGlowContour: outerGlow.contour,
      styleGlowNoise: outerGlow.noise ?? 0,
      styleGlowTechnique: outerGlow.precise ? 'precise' : 'softer',
      ...glowExtraValues('styleGlow', outerGlow),
    }),
    ...(innerGlow && {
      styleInnerGlow: true,
      styleInnerGlowHidden: innerGlow.hidden === true,
      styleInnerGlowColor: innerGlow.color,
      styleInnerGlowOpacity: innerGlow.opacity,
      styleInnerGlowSize: innerGlow.size,
      styleInnerGlowSource: innerGlow.source ?? 'edge',
      styleInnerGlowChoke: innerGlow.spread,
      styleInnerGlowBlend: innerGlow.blend,
      styleInnerGlowContour: innerGlow.contour,
      styleInnerGlowNoise: innerGlow.noise ?? 0,
      styleInnerGlowTechnique: innerGlow.precise ? 'precise' : 'softer',
      ...glowExtraValues('styleInnerGlow', innerGlow),
    }),
    ...(patternOverlay && {
      stylePattern: true,
      stylePatternHidden: patternOverlay.hidden === true,
      stylePatternName: patternOverlay.pattern,
      stylePatternColor: patternOverlay.color,
      stylePatternBackground: patternOverlay.background,
      stylePatternSize: patternOverlay.size,
      stylePatternImage: patternOverlay.image ?? '',
      stylePatternAngle: patternOverlay.angle ?? 0,
      stylePatternX: patternOverlay.x ?? 0,
      stylePatternY: patternOverlay.y ?? 0,
      stylePatternOpacity: patternOverlay.opacity,
      stylePatternBlend: patternOverlay.blend,
    }),
    ...(satin && {
      styleSatin: true,
      styleSatinHidden: satin.hidden === true,
      styleSatinColor: satin.color,
      styleSatinOpacity: satin.opacity,
      styleSatinBlend: satin.blend,
      styleSatinAngle: satin.angle,
      styleSatinDistance: satin.distance,
      styleSatinSize: satin.size,
      styleSatinInvert: satin.invert,
      styleSatinContour: satin.contour ?? 'linear',
    }),
    ...(bevel && {
      styleBevel: true,
      styleBevelHidden: bevel.hidden === true,
      styleBevelKind: bevel.kind,
      styleBevelTechnique: bevel.technique,
      styleBevelDepth: bevel.depth,
      styleBevelDown: bevel.down,
      styleBevelSize: bevel.size,
      styleBevelSoften: bevel.soften,
      styleBevelAngle: bevel.angle,
      styleBevelAltitude: bevel.altitude,
      styleBevelHighlight: bevel.highlightColor,
      styleBevelHighlightOpacity: bevel.highlightOpacity,
      styleBevelShadow: bevel.shadowColor,
      styleBevelShadowOpacity: bevel.shadowOpacity,
      styleBevelHighlightBlend: bevel.highlightBlend,
      styleBevelShadowBlend: bevel.shadowBlend,
      styleBevelContour: bevel.contour,
      styleBevelGloss: bevel.gloss,
      styleBevelGlobal: bevel.global === true,
    }),
  };
}

/** Where the document's light comes from when it says nothing: Photoshop's. */
export const GLOBAL_LIGHT = { angle: 120, altitude: 30 } as const;

/**
 * The switches of the effects that can use the document's light, with the
 * values it sets: their angle, and the bevel's altitude too.
 */
export const GLOBAL_LIGHT_VALUES = {
  styleShadowGlobal: { angle: 'styleShadowAngle' },
  styleInnerShadowGlobal: { angle: 'styleInnerShadowAngle' },
  styleBevelGlobal: {
    angle: 'styleBevelAngle',
    altitude: 'styleBevelAltitude',
  },
} as const satisfies Record<
  string,
  { angle: keyof typeof STYLE_PROPS; altitude?: keyof typeof STYLE_PROPS }
>;
