import { type FormValues, getLayerSpec, normalizeValue } from '@photo/engine';

/*
 * What a filter or an effect from the sheet starts with where its layer's own start
 * would hardly show: sizes in pixels grown with the photo (4 px on 24 MP
 * is nothing once the photo fits the window), and the few that are weak
 * at any size. Only what the sheet adds: the layers' own starts, which
 * agents read, stay (docs/build/items/S-17.md).
 */

/** The longer side a layer's own start in pixels is right for, or less. */
const RIGHT_FOR = 1000;

/** A layer, and the option of it that decides what it does. */
const key = (kind: string, option?: string) =>
  option ? `${kind}:${option}` : kind;

/** The props in pixels that grow with the photo, and by which options. */
const SIZES: Readonly<Record<string, readonly string[]>> = {
  gallery: ['size'],
  'stylize:oil': ['brush'],
  'stylize:emboss': ['height'],
  'stylize:extrude': ['blockSize', 'depth'],
  // Its reach: 128 px at 100%.
  displace: ['horizontal', 'vertical'],
  'svg-filter': ['unit'],
  // Detail and specks: about half as fast as the photo (docs/build/items/S-14.md).
  sharpen: ['radius'],
  'high-pass': ['radius'],
  median: ['radius'],
};

type Own = {
  /** The most a size grows to: past it the effect falls apart or drags. */
  most?: number;
  /** How much faster than the photo it grows, where it hardly shows; under 1, slower. */
  faster?: number;
  /** Values of its own from the start, whatever the photo's size. */
  always?: FormValues;
  /** Values on a photo its sizes grow on. */
  large?: FormValues;
};

/** Tuned by eye and by how far a 24 MP photo seen at 1000 px changes. */
const OWN: Readonly<Record<string, Own>> = {
  // The weave they lay on the photo turns from cloth to a grid of lines.
  'gallery:texturizer': { most: 12 },
  'gallery:rough-pastels': { most: 12 },
  'gallery:underpainting': { most: 12 },
  'gallery:conte-crayon': { most: 12 },
  // Smudged past recognizing.
  'gallery:chrome': { most: 12 },
  'gallery:bas-relief': { most: 12 },
  // Its highlights fade as they widen.
  'gallery:plastic-wrap': { most: 8, large: { strength: 100, detail: 10 } },
  // Grains of one pixel, whatever the size: stronger instead.
  'gallery:grain': { most: 4, large: { strength: 100 } },
  'gallery:film-grain': { most: 4, large: { strength: 100 } },
  'gallery:sprayed-strokes': { faster: 1.25, large: { strength: 100 } },
  'stylize:oil': { faster: 1.25 },
  // Longer strokes take longer to draw: the least that shows them.
  'gallery:colored-pencil': { most: 16 },
  'gallery:crosshatch': { most: 16 },
  // Its light is its ink: black, there is none.
  'gallery:neon-glow': { always: { ink: '#ff3fd2' } },
  'distort:zigzag': { always: { amount: 100 } },
  // Mostly dark but for their light: as they start, a photo hardly changes.
  'lens-flare:zoom': { always: { brightness: 200 } },
  'lens-flare:prime35': { always: { brightness: 200 } },
  'lens-flare:prime105': { always: { brightness: 300 } },
  'lens-flare:movie': { always: { brightness: 200 } },
  // Of a photo's shorter side, so as strong on any; these hardly show as they start.
  'blur:motion': { always: { distance: 6 } },
  'blur:path': { always: { distance: 6 } },
  'blur:surface': { always: { radius: 3 } },
  'blur:smart': { always: { radius: 3 } },
  sharpen: { faster: 0.5 },
  // Gray over the photo by itself: mixed in, it is the sharpening it is for.
  'high-pass': { faster: 0.5, always: { blend: 'overlay' } },
  median: { faster: 0.5 },
  // With no surface to catch it, light from one side is the same anywhere.
  'lighting:infinite': { always: { height: 40 } },
};

const startOf = (kind: string, prop: string): number =>
  Number(getLayerSpec(kind)?.props[prop]?.default);

/**
 * The values a filter starts with on a photo whose longer side is `long`
 * pixels, beside the option that says what it does.
 */
export function startValues(
  kind: string,
  option: string | undefined,
  long: number,
): FormValues {
  const own = OWN[key(kind, option)] ?? {};
  const grown = long > RIGHT_FOR;
  const values: FormValues = { ...own.always, ...(grown ? own.large : {}) };
  if (!grown) return values;
  for (const prop of SIZES[key(kind, option)] ?? SIZES[kind] ?? []) {
    const start = startOf(kind, prop);
    const spec = getLayerSpec(kind)?.props[prop];
    if (!spec) continue;
    const size = Math.min(
      own.most ?? Number.POSITIVE_INFINITY,
      Math.round((start * long * (own.faster ?? 1)) / RIGHT_FOR),
    );
    values[prop] = normalizeValue(spec, Math.max(start, size));
  }
  return values;
}

/** The kinds and options the tables name, for their test. */
export const STARTS_NAMED = [...Object.keys(SIZES), ...Object.keys(OWN)];
