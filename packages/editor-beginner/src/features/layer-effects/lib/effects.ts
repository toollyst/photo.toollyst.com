import { msg } from '@photo/editor';
import {
  effectProps,
  type PropSchema,
  type PropSpec,
  STYLE_PROPS,
  type StyleEffect,
} from '@photo/engine';

/** Each effect as the menu shows it, and the settings its row opens with; the rest are behind More. */
const EFFECTS: Record<StyleEffect, { d: string; first: readonly string[] }> = {
  styleShadow: {
    d: 'M3 3h9v9H3z M7.5 17H17V7.5',
    first: ['Color', 'Opacity', 'Angle', 'Global', 'Distance', 'Size'],
  },
  styleInnerShadow: {
    d: 'M3 3h14v14H3z M6.5 17V6.5H17',
    first: ['Color', 'Opacity', 'Angle', 'Global', 'Distance', 'Size'],
  },
  styleGlow: {
    d: 'M7 7h6v6H7z M10 1.5v2.5 M10 16v2.5 M1.5 10H4 M16 10h2.5 M4 4l1.5 1.5 M14.5 14.5 16 16 M16 4l-1.5 1.5 M5.5 14.5 4 16',
    first: ['Fill', 'Color', 'Stops', 'ColorEnd', 'Opacity', 'Size'],
  },
  styleInnerGlow: {
    d: 'M3 3h14v14H3z M10 5.5V8 M10 12v2.5 M5.5 10H8 M12 10h2.5',
    first: ['Fill', 'Color', 'Stops', 'ColorEnd', 'Opacity', 'Size', 'Source'],
  },
  styleStroke: {
    d: 'M2.5 2.5h15v15h-15z M5.5 5.5h9v9h-9z',
    first: [
      'Width',
      'Position',
      'Fill',
      'Color',
      'GradientFrom',
      'GradientStops',
      'GradientTo',
      'GradientStyle',
      'GradientAngle',
      'Pattern',
      'PatternImage',
      'PatternBackground',
      'PatternSize',
      'Opacity',
    ],
  },
  styleOverlay: {
    d: 'M3 3h14v14H3z M6 14l8-8 M9.5 14 14 9.5 M6 10.5 10.5 6',
    first: ['Color', 'Opacity', 'Blend'],
  },
  styleGradient: {
    d: 'M3 3h14v14H3z M6.5 3v14 M10.5 3v14 M15 3v14',
    first: ['Type', 'From', 'Stops', 'To', 'Style', 'Angle', 'Opacity'],
  },
  stylePattern: {
    d: 'M3 3h14v14H3z M7 7h.01 M13 7h.01 M10 10h.01 M7 13h.01 M13 13h.01',
    first: ['Name', 'Image', 'Color', 'Background', 'Size', 'Angle', 'Opacity'],
  },
  styleSatin: {
    d: 'M3 3h14v14H3z M3 13c4 0 4-7 7-7s3 7 7 7',
    first: ['Color', 'Opacity', 'Angle', 'Distance', 'Size'],
  },
  styleBevel: {
    d: 'M2.5 2.5h15v15h-15z M6 6h8v8H6z M2.5 2.5 6 6 M17.5 2.5 14 6 M2.5 17.5 6 14 M17.5 17.5 14 14',
    first: [
      'Kind',
      'Technique',
      'Depth',
      'Size',
      'Soften',
      'Angle',
      'Altitude',
      'Global',
    ],
  },
};

/** An effect's settings by what is left of their names without the effect's, where the whole says it again. */
const SHORT: Record<string, string> = {
  Angle: msg('Angle'),
  Background: msg('Background'),
  Blend: msg('Blend'),
  Choke: msg('Choke'),
  Color: msg('Color'),
  ColorEnd: msg('End color'),
  Contour: msg('Contour'),
  Distance: msg('Distance'),
  Fill: msg('Fill'),
  Jitter: msg('Jitter'),
  Name: msg('Pattern'),
  Noise: msg('Noise'),
  Opacity: msg('Opacity'),
  Position: msg('Position'),
  Range: msg('Range'),
  Size: msg('Size'),
  Source: msg('From'),
  Spread: msg('Spread'),
  Stops: msg('Colors'),
  Technique: msg('Technique'),
  Width: msg('Width'),
};

export type EffectSetting = { key: string; spec: PropSpec; short?: string };

export type EffectForm = {
  name: string;
  /** Its picture, on 20 × 20. */
  d: string;
  first: EffectSetting[];
  more: EffectSetting[];
};

const made = new Map<StyleEffect, EffectForm>();

/** What an effect is called and set by. */
export function effectForm(effect: StyleEffect): EffectForm {
  const known = made.get(effect);
  if (known) return known;
  const props: PropSchema = effectProps(effect);
  const { d, first } = EFFECTS[effect];
  const setting = (key: string): EffectSetting => ({
    key,
    spec: props[key],
    short: SHORT[key.slice(effect.length)],
  });
  const keys = first.map((end) => effect + end);
  const form = {
    name: STYLE_PROPS[effect].label,
    d,
    first: keys.map(setting),
    more: Object.keys(props)
      .filter((key) => !keys.includes(key) && key !== `${effect}Hidden`)
      .map(setting),
  };
  made.set(effect, form);
  return form;
}

/**
 * A setting said in the photo's pixels where it is kept as a share of its
 * shorter side; `one`: what a pixel is, in that share.
 */
export function inPixels(spec: PropSpec, one: number): PropSpec {
  if (spec.type !== 'number' || !spec.of) return spec;
  const { sliderMax = spec.max } = spec;
  const most = sliderMax / one;
  return {
    ...spec,
    unit: 'px',
    min: spec.min / one,
    max: Math.round(spec.max / one),
    sliderMax: Math.round(most),
    step: most > 100 ? 1 : 0.1,
    default: spec.default / one,
  };
}
