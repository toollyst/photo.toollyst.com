import {
  type FormValues,
  getLayerSpec,
  layerKindOf,
  layerSpecs,
} from '@photo/engine';

import { manualLayerTool } from './layers';

/**
 * What a layer does when one of its props decides it (`variants` in its
 * spec): each option of that prop is a thing of its own to people, by its
 * own name.
 */
export type LayerVariant = {
  kind: string;
  /** The prop, and the option of it. */
  prop: string;
  value: string;
  /** Read on its own, e.g. `Stained glass`, `Spotlight`. */
  name: string;
  /** The option as the layer's settings say it. */
  label: string;
  /** The heading the option is under in its settings, if any. */
  group?: string;
};

/**
 * The names of options that don't say what they are out of their settings
 * (`Point`), or that are another layer's too (`Grain`).
 */
const NAMES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  blur: {
    gaussian: 'Gaussian blur',
    box: 'Box blur',
    motion: 'Motion blur',
    spin: 'Spin blur',
    zoom: 'Zoom blur',
    surface: 'Surface blur',
    smart: 'Smart blur',
    average: 'Average color',
    lens: 'Lens blur',
    depth: 'Blur by depth',
    iris: 'Iris blur',
    field: 'Field blur',
    path: 'Path blur',
  },
  filter: { bw: 'Black & white look', chrome: 'Chrome look' },
  gallery: { grain: 'Grain texture' },
  mirror: {
    left: 'Left mirror',
    right: 'Right mirror',
    top: 'Top mirror',
    bottom: 'Bottom mirror',
    quad: 'Four-way mirror',
  },
  'lens-flare': {
    zoom: 'Zoom lens flare',
    prime35: '35 mm lens flare',
    prime105: '105 mm lens flare',
    movie: 'Movie lens flare',
  },
  flame: {
    along: 'Flame',
    rising: 'Burning line',
    candle: 'Candle flame',
  },
  tree: Object.fromEntries(
    ['oak', 'maple', 'birch', 'poplar', 'willow', 'pine', 'spruce', 'palm'].map(
      (each) => [each, `${each[0].toUpperCase()}${each.slice(1)} tree`],
    ),
  ),
  'picture-frame': {
    wood: 'Wood frame',
    gilded: 'Gilded frame',
    black: 'Black and gold frame',
    mat: 'Mat frame',
    lines: 'Line frame',
    deco: 'Art deco frame',
    vine: 'Vine frame',
    garland: 'Garland frame',
    flowers: 'Flower frame',
    dots: 'Dotted frame',
    waves: 'Wavy frame',
    scrolls: 'Scroll frame',
    stamp: 'Postage stamp frame',
  },
  lighting: {
    spot: 'Spotlight',
    point: 'Point light',
    infinite: 'Directional light',
  },
};

/** What a kind can do, one each: none when no prop of it decides that. */
export function layerVariants(kind: string): LayerVariant[] {
  const spec = getLayerSpec(kind);
  const prop = spec?.variants;
  const select = prop ? spec.props[prop] : undefined;
  if (!prop || select?.type !== 'select') return [];
  return select.options.map(({ value, label, group }) => ({
    kind,
    prop,
    value: String(value),
    name: NAMES[kind]?.[value] ?? label,
    label,
    group,
  }));
}

/** Each kind's deciding prop, its start, and its names by option. */
const named = new Map(
  Object.keys(layerSpecs).flatMap((kind) => {
    const variants = layerVariants(kind);
    if (!variants.length) return [];
    const { prop } = variants[0];
    const select = getLayerSpec(kind)?.props[prop];
    return [
      [
        kind,
        {
          prop,
          start: String(select?.default),
          names: new Map(variants.map(({ value, name }) => [value, name])),
        },
      ] as const,
    ];
  }),
);

/** The option a kind starts with, or undefined when it has no variants. */
export const startVariant = (kind: string) => named.get(kind)?.start;

/**
 * What a step is called: as a person named it, else, in English, what it
 * does now when a prop decides that, else its layer. Read from its values,
 * so it follows them.
 */
export function stepName(step: {
  toolId: string;
  values: FormValues;
  name?: string;
}): string | undefined {
  if (step.name) return step.name;
  const kind = layerKindOf(step.toolId);
  if (!kind) return undefined;
  // Its pixels are another photo's: a person's open eyes.
  if (kind === 'patch' && step.values.asset) return 'Open eyes';
  const variants = named.get(kind);
  const name = variants?.names.get(
    String(step.values[variants.prop] ?? variants.start),
  );
  return name ?? manualLayerTool(kind)?.name;
}
