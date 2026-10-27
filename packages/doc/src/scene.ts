import { stableStringify } from '@photo/engine';

import type { PhotoDocument } from './document';
import type { Edit } from './edit';

/*
 * The scene a photo shows, read as an expert reads it before editing: the
 * camera (its lens, horizon and vanishing points, field of view, focus,
 * exposure, the traces it leaves on the pixels), the lights, and the
 * scene's layers (surfaces, objects, and what one leaves on another: a
 * shadow, a reflection, haze). Every value says how sure it is and where
 * it came from. Kept with the document and never drawn: the engine reads
 * it in, a person or the agent corrects it, and the edits that complete,
 * add or remove things in the photo read it. Each edit one undo.
 *
 * Where: the photo as the camera took it, before the canvas steps (crop,
 * turn, size, canvas size): x 0–1 across, y 0–1 down its source picture.
 * A matte is an asset at the source picture's size. A vanishing point at
 * infinity is a direction (a unit vector). A plane's homography maps the
 * photo (0–1) to the plane laid flat, where 0–1 is what its layer covers;
 * it is kept with its last value 1.
 *
 * Who wins: what a person set stays when the scene is read again, a value
 * they set to none (null) too, and what they took out stays out. A model's,
 * a measure's and the agent's values give way to a new reading.
 *
 * Ids: whoever reads the scene gives the same thing the same id each time,
 * so a reading meets what was read and corrected before. An empty id, or
 * one given twice, is left out (the first stays), on every way in.
 */

/** Where a value of the scene came from: a model, a measurement of the pixels, a person, the agent's own judgement. */
export type SceneSource = 'model' | 'measure' | 'person' | 'agent';

/** A value of the scene, how sure it is (0–1) and where it came from; `by` names the model or measure. */
export type Known<T> = {
  value: T;
  sure: number;
  from: SceneSource;
  by?: string;
};

/** A point on the photo, 0–1 of its width and height (y down). */
export type ScenePoint = { x: number; y: number };

/** Depths in metres, or only relative to each other. */
export type DepthUnit = 'm' | 'relative';

/**
 * Where parallel lines of the scene meet: a point (may lie far off the
 * photo), or with `far` the direction they head to (a unit vector), and
 * which of the scene's directions they run in, if known.
 */
export type VanishingPoint = ScenePoint & {
  far?: true;
  axis?: 'across' | 'up' | 'depth';
};

/** The traces the camera left on every pixel, found in flat parts of the photo. */
export type CameraTraces = {
  /** The noise's standard deviation per channel, 0–1 of full scale. */
  noise?: Known<{ r: number; g: number; b: number } | null>;
  /** JPEG compression: its quality (0–100) and block size in pixels (0 when none shows). */
  compression?: Known<{ quality: number; block: number } | null>;
  /** Sharpening: how much (%, up to 1000) and its radius in the source's pixels (up to 100). */
  sharpening?: Known<{ amount: number; radius: number } | null>;
  /** Vignetting: −1–1 (below 0 darker corners) and where it starts, 0–1 from the middle. */
  vignette?: Known<{ amount: number; midpoint: number } | null>;
};

/** A light: where it came from, how soft, its color. */
export type SceneLight = {
  /**
   * Around the camera, in degrees 0–360: 0 from behind the camera, 90 from
   * the right, 180 from in front of it (back light), 270 from the left.
   */
  azimuth: number;
  /** Degrees above the horizon, −90–90. */
  altitude: number;
  /** 0 hard (direct sun) to 1 soft (overcast). */
  softness: number;
  kelvin?: number;
  /** What it was told by: the shadows, the sun's place (where and when it was taken), the sky. */
  basis: 'shadows' | 'sun' | 'sky';
};

/** The camera's values; null is "none", said by whoever set it. */
export type SceneCamera = {
  /** 35 mm equivalent focal length in mm, radial distortion (k1, −1–1), and the lens profile if known. */
  lens?: Known<{
    focal?: number;
    distortion?: number;
    profile?: string;
  } | null>;
  /** The horizon: a point on it and its turn in degrees (−90–90, above 0 turning down to the right). */
  horizon?: Known<{ x: number; y: number; angle: number } | null>;
  vanishing?: (Known<VanishingPoint> & { id: string })[];
  /** The horizontal field of view, in degrees (0–180). */
  fov?: Known<number | null>;
  /** The distance in focus and the nearest and farthest sharp. */
  focus?: Known<{
    distance: number;
    near: number;
    far: number;
    in: DepthUnit;
  } | null>;
  exposure?: Known<{
    ev?: number;
    iso?: number;
    shutter?: number;
    aperture?: number;
  } | null>;
  traces?: CameraTraces;
};

/** A surface (ground, wall, sky), an object (a person, a car, a hedge), or what one leaves on another. */
export type SceneLayerKind = 'surface' | 'object' | 'effect';

/** What an effect layer is. One read as anything else is left unsaid (its layer stays). */
export type SceneEffect = 'shadow' | 'reflection' | 'haze' | 'glow';

export type SceneLayer = {
  id: string;
  kind: Known<SceneLayerKind>;
  name: Known<string>;
  /** An effect layer: what it is and the layer it comes from (it goes when that does). */
  effect?: Known<SceneEffect>;
  of?: Known<string>;
  /** How far it is, nearest to farthest. */
  depth?: Known<{ near: number; far: number; in: DepthUnit }>;
  /** What it is made of, the size of its structure (clumps, grain) in the source's pixels and its direction (0–180°). */
  material?: Known<{ name: string; grain?: number; direction?: number }>;
  /** Where it is: the asset of its coverage, 0–1, soft at its edges. */
  matte?: Known<string>;
  /** A plane's homography, 3 × 3 row by row, its last value 1. */
  plane?: Known<number[]>;
  /** Where it touches the ground. */
  ground?: Known<ScenePoint[]>;
  /** Its place front to back: higher hides lower where they meet; equal ones stand side by side. */
  order?: Known<number>;
};

/** Something taken out of the scene, and by whom: a person's stays out when the scene is read again. */
export type SceneRemoved = { id: string; by: SceneSource };

export type Scene = {
  camera?: SceneCamera;
  lights?: (Known<SceneLight> & { id: string })[];
  layers?: SceneLayer[];
  removed?: SceneRemoved[];
};

/** Why a reading or a fix was turned away. */
export type SceneProblem = { problem: string };

export const isSceneProblem = (value: unknown): value is SceneProblem =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as SceneProblem).problem === 'string';

// The one check of every value, wherever it comes in. A value that fails
// turns a reading or a fix away; in a kept document it is left out.

class Bad extends Error {}
const fail = (what: string): never => {
  throw new Bad(what);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The longest name, id or profile kept. */
const TEXT = 200;
/** The most ground points a layer keeps. */
const POINTS = 1000;

const SOURCES = new Set<SceneSource>(['model', 'measure', 'person', 'agent']);
const KINDS = new Set<SceneLayerKind>(['surface', 'object', 'effect']);
const EFFECTS = new Set<SceneEffect>(['shadow', 'reflection', 'haze', 'glow']);
const UNITS = new Set<DepthUnit>(['m', 'relative']);
const BASES = new Set(['shadows', 'sun', 'sky']);
const AXES = new Set(['across', 'up', 'depth']);

function number(
  value: unknown,
  what: string,
  least = -Infinity,
  most = Infinity,
  open = false,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fail(`${what} is not a number`);
  }
  if (open ? value <= least || value >= most : value < least || value > most) {
    return fail(`${what} is out of range`);
  }
  return value;
}

const optional = <T>(value: unknown, check: (value: unknown) => T) =>
  value === undefined ? undefined : check(value);

function text(value: unknown, what: string): string {
  if (typeof value !== 'string' || !value || value.length > TEXT) {
    return fail(`${what} must be 1–${TEXT} letters`);
  }
  return value;
}

function object(value: unknown, what: string): Record<string, unknown> {
  return isObject(value) ? value : fail(`${what} is not an object`);
}

function oneOf<T extends string>(value: unknown, set: Set<T>, what: string): T {
  return set.has(value as T) ? (value as T) : fail(`${what} is not known`);
}

/** Leaves out keys whose value is undefined, so equal scenes are written alike. */
const defined = <T extends object>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, each]) => each !== undefined),
  ) as T;

const unit = (value: unknown, what: string) =>
  oneOf(value, UNITS, `${what}.in`);

const span = (value: unknown, what: string) => {
  const v = object(value, what);
  const near = number(v.near, `${what}.near`, 0);
  return {
    near,
    far: number(v.far, `${what}.far`, near),
    in: unit(v.in, what),
  };
};

type Checks<T> = { [K in keyof T]-?: (value: unknown) => NonNullable<T[K]> };

const CAMERA: Checks<
  Pick<SceneCamera, 'lens' | 'horizon' | 'fov' | 'focus' | 'exposure'>
> = {
  lens: (value) =>
    known(
      value,
      'lens',
      (v) => {
        const o = object(v, 'lens');
        return defined({
          focal: optional(o.focal, (x) =>
            number(x, 'lens.focal', 0, 10000, true),
          ),
          distortion: optional(o.distortion, (x) =>
            number(x, 'lens.distortion', -1, 1),
          ),
          profile: optional(o.profile, (x) => text(x, 'lens.profile')),
        });
      },
      true,
    ),
  horizon: (value) =>
    known(
      value,
      'horizon',
      (v) => {
        const o = object(v, 'horizon');
        return {
          x: number(o.x, 'horizon.x'),
          y: number(o.y, 'horizon.y'),
          angle: number(o.angle, 'horizon.angle', -90, 90),
        };
      },
      true,
    ),
  fov: (value) =>
    known(value, 'fov', (v) => number(v, 'fov', 0, 180, true), true),
  focus: (value) =>
    known(
      value,
      'focus',
      (v) => {
        const o = object(v, 'focus');
        return {
          distance: number(o.distance, 'focus.distance', 0),
          ...span(o, 'focus'),
        };
      },
      true,
    ),
  exposure: (value) =>
    known(
      value,
      'exposure',
      (v) => {
        const o = object(v, 'exposure');
        return defined({
          ev: optional(o.ev, (x) => number(x, 'exposure.ev')),
          iso: optional(o.iso, (x) =>
            number(x, 'exposure.iso', 0, Infinity, true),
          ),
          shutter: optional(o.shutter, (x) =>
            number(x, 'exposure.shutter', 0, Infinity, true),
          ),
          aperture: optional(o.aperture, (x) =>
            number(x, 'exposure.aperture', 0, Infinity, true),
          ),
        });
      },
      true,
    ),
};

const TRACES: Checks<CameraTraces> = {
  noise: (value) =>
    known(
      value,
      'noise',
      (v) => {
        const o = object(v, 'noise');
        return {
          r: number(o.r, 'noise.r', 0, 1),
          g: number(o.g, 'noise.g', 0, 1),
          b: number(o.b, 'noise.b', 0, 1),
        };
      },
      true,
    ),
  compression: (value) =>
    known(
      value,
      'compression',
      (v) => {
        const o = object(v, 'compression');
        const block = number(o.block, 'compression.block', 0, 64);
        if (!Number.isInteger(block)) fail('compression.block is not whole');
        return {
          quality: number(o.quality, 'compression.quality', 0, 100),
          block,
        };
      },
      true,
    ),
  sharpening: (value) =>
    known(
      value,
      'sharpening',
      (v) => {
        const o = object(v, 'sharpening');
        return {
          amount: number(o.amount, 'sharpening.amount', 0, 1000),
          radius: number(o.radius, 'sharpening.radius', 0, 100),
        };
      },
      true,
    ),
  vignette: (value) =>
    known(
      value,
      'vignette',
      (v) => {
        const o = object(v, 'vignette');
        return {
          amount: number(o.amount, 'vignette.amount', -1, 1),
          midpoint: number(o.midpoint, 'vignette.midpoint', 0, 1),
        };
      },
      true,
    ),
};

function vanishingPoint(value: unknown): VanishingPoint {
  const o = object(value, 'vanishing');
  let x = number(o.x, 'vanishing.x');
  let y = number(o.y, 'vanishing.y');
  const far = o.far === true ? (true as const) : undefined;
  if (far) {
    const length = Math.hypot(x, y);
    if (length < 1e-9) fail('a far vanishing point needs a direction');
    x /= length;
    y /= length;
  }
  return defined({
    x,
    y,
    far,
    axis: optional(o.axis, (a) =>
      oneOf(a, AXES as Set<'across' | 'up' | 'depth'>, 'vanishing.axis'),
    ),
  });
}

function light(value: unknown): SceneLight {
  const o = object(value, 'light');
  return defined({
    azimuth: number(o.azimuth, 'light.azimuth', 0, 360),
    altitude: number(o.altitude, 'light.altitude', -90, 90),
    softness: number(o.softness, 'light.softness', 0, 1),
    kelvin: optional(o.kelvin, (k) => number(k, 'light.kelvin', 1000, 40000)),
    basis: oneOf(o.basis, BASES, 'light.basis') as SceneLight['basis'],
  });
}

/** A homography kept with its last value 1, if it can be undone. */
function plane(value: unknown): number[] {
  if (!Array.isArray(value) || value.length !== 9) {
    return fail('plane needs 9 numbers');
  }
  const m = value.map((each, i) => number(each, `plane[${i}]`));
  if (Math.abs(m[8]) < 1e-12) fail('plane’s last value is 0');
  const h = m.map((each) => each / m[8]);
  const det =
    h[0] * (h[4] * h[8] - h[5] * h[7]) -
    h[1] * (h[3] * h[8] - h[5] * h[6]) +
    h[2] * (h[3] * h[7] - h[4] * h[6]);
  if (Math.abs(det) < 1e-12) fail('plane cannot be undone');
  return h;
}

/** A layer's values but its id and kind, each a `Known`. */
const LAYER: Checks<Omit<SceneLayer, 'id' | 'kind' | 'effect'>> = {
  name: (value) => known(value, 'name', (v) => text(v, 'name')),
  of: (value) => known(value, 'of', (v) => text(v, 'of')),
  depth: (value) => known(value, 'depth', (v) => span(v, 'depth')),
  material: (value) =>
    known(value, 'material', (v) => {
      const o = object(v, 'material');
      return defined({
        name: text(o.name, 'material.name'),
        grain: optional(o.grain, (g) =>
          number(g, 'material.grain', 0, Infinity, true),
        ),
        direction: optional(o.direction, (d) =>
          number(d, 'material.direction', 0, 180),
        ),
      });
    }),
  matte: (value) => known(value, 'matte', (v) => text(v, 'matte')),
  plane: (value) => known(value, 'plane', plane),
  ground: (value) =>
    known(value, 'ground', (v) => {
      if (!Array.isArray(v) || v.length > POINTS) {
        return fail(`ground needs up to ${POINTS} points`);
      }
      return v.map((each) => {
        const o = object(each, 'ground point');
        return { x: number(o.x, 'ground.x'), y: number(o.y, 'ground.y') };
      });
    }),
  order: (value) => known(value, 'order', (v) => number(v, 'order')),
};
const LAYER_KEYS = Object.keys(LAYER) as (keyof typeof LAYER)[];
const CAMERA_KEYS = Object.keys(CAMERA) as (keyof typeof CAMERA)[];
const TRACE_KEYS = Object.keys(TRACES) as (keyof CameraTraces)[];

function known<T>(
  value: unknown,
  what: string,
  check: (value: unknown) => T,
  noneAllowed = false,
): Known<T> {
  const o = object(value, what);
  const sure = number(o.sure, `${what}.sure`, 0, 1);
  const from = oneOf(o.from, SOURCES, `${what}.from`);
  return defined({
    value: noneAllowed && o.value === null ? (null as T) : check(o.value),
    sure,
    from,
    by: optional(o.by, (b) => text(b, `${what}.by`)),
  });
}

/** An effect read as something it does not know is left unsaid, not turned away. */
function effectOf(value: unknown): Known<SceneEffect> | undefined {
  const o = object(value, 'effect');
  return EFFECTS.has(o.value as SceneEffect)
    ? known(value, 'effect', (v) => v as SceneEffect)
    : undefined;
}

/** Whether something given has an id to be known by: one without is left out, not turned away. */
const hasId = (value: unknown) =>
  isObject(value) && typeof value.id === 'string' && value.id !== '';

/** Each with an id kept once, the first; empty ids left out. */
const firstOf = <T extends { id: string }>(list: T[]) => {
  const seen = new Set<string>();
  return list.filter((each) => {
    if (!each.id || seen.has(each.id)) return false;
    seen.add(each.id);
    return true;
  });
};

/**
 * A scene as given, checked: strict turns it away at its first bad value
 * (thrown); else what is bad is left out, piece by piece.
 */
function checked(given: unknown, strict: boolean): Scene {
  const o = object(given, 'scene');
  const each = <T>(read: () => T): T | undefined => {
    try {
      return read();
    } catch (error) {
      if (strict || !(error instanceof Bad)) throw error;
      return undefined;
    }
  };
  const list = (value: unknown, what: string): unknown[] =>
    value === undefined
      ? []
      : Array.isArray(value)
        ? value
        : fail(`${what} is not a list`);
  const camera = isObject(o.camera)
    ? (o.camera as Record<string, unknown>)
    : o.camera === undefined
      ? {}
      : fail('camera is not an object');
  const traces = isObject(camera.traces) ? camera.traces : {};
  const cleanTraces = defined(
    Object.fromEntries(
      TRACE_KEYS.map((key) => [
        key,
        traces[key] === undefined
          ? undefined
          : each(() => TRACES[key](traces[key])),
      ]),
    ) as CameraTraces,
  );
  const vanishing = firstOf(
    list(camera.vanishing, 'vanishing')
      .filter(hasId)
      .flatMap((point) => {
        const read = each(() => ({
          ...known(point, 'vanishing', vanishingPoint),
          id: text(object(point, 'vanishing').id, 'vanishing.id'),
        }));
        return read ? [read] : [];
      }),
  );
  const cleanCamera = defined({
    ...(Object.fromEntries(
      CAMERA_KEYS.map((key) => [
        key,
        camera[key] === undefined
          ? undefined
          : each(() => CAMERA[key](camera[key])),
      ]),
    ) as SceneCamera),
    vanishing: vanishing.length ? vanishing : undefined,
    traces: Object.keys(cleanTraces).length ? cleanTraces : undefined,
  });
  const lights = firstOf(
    list(o.lights, 'lights')
      .filter(hasId)
      .flatMap((one) => {
        const read = each(() => ({
          ...known(one, 'light', light),
          id: text(object(one, 'light').id, 'light.id'),
        }));
        return read ? [read] : [];
      }),
  );
  const layers = firstOf(
    list(o.layers, 'layers')
      .filter(hasId)
      .flatMap((one) => {
        const read = each((): SceneLayer => {
          const l = object(one, 'layer');
          const id = text(l.id, 'layer.id');
          if (l.kind === undefined || l.name === undefined) {
            fail(`layer ${id} needs a kind and a name`);
          }
          return defined({
            id,
            kind: known(l.kind, 'kind', (v) => oneOf(v, KINDS, 'kind')),
            effect: l.effect === undefined ? undefined : effectOf(l.effect),
            ...(Object.fromEntries(
              LAYER_KEYS.map((key) => [
                key,
                l[key] === undefined
                  ? undefined
                  : key === 'name'
                    ? LAYER[key](l[key])
                    : each(() => LAYER[key](l[key])),
              ]),
            ) as Omit<SceneLayer, 'id' | 'kind' | 'effect'>),
          }) as SceneLayer;
        });
        return read ? [read] : [];
      }),
  );
  const removed = firstOf(
    list(o.removed, 'removed')
      .filter(hasId)
      .flatMap((one) => {
        const read = each(() => {
          const r = object(one, 'removed');
          return {
            id: text(r.id, 'removed.id'),
            by: oneOf(r.by, SOURCES, 'removed.by'),
          };
        });
        return read ? [read] : [];
      }),
  );
  return tidy({
    camera: cleanCamera,
    lights,
    layers,
    removed,
  });
}

/**
 * Effect layers whose layer is gone go too, and theirs after them; one a
 * person had corrected is marked as taken out by them. Empty parts left
 * out.
 */
function tidy(scene: Scene): Scene {
  let layers = scene.layers ?? [];
  const removed = [...(scene.removed ?? [])];
  for (;;) {
    const ids = new Set(layers.map((layer) => layer.id));
    const loose = layers.filter(
      (layer) => layer.of && !ids.has(layer.of.value),
    );
    if (!loose.length) break;
    for (const layer of loose) {
      if (touched(layer) && !removed.some((each) => each.id === layer.id)) {
        removed.push({ id: layer.id, by: 'person' });
      }
    }
    layers = layers.filter((layer) => !loose.includes(layer));
  }
  const camera = defined(scene.camera ?? {});
  return defined({
    camera: Object.keys(camera).length ? camera : undefined,
    lights: scene.lights?.length ? scene.lights : undefined,
    layers: layers.length ? layers : undefined,
    removed: removed.length ? removed : undefined,
  });
}

/** A kept scene as this version reads it: what is malformed left out. */
export function sceneOf(kept: unknown): Scene {
  if (!isObject(kept)) return {};
  return checked(kept, false);
}

const byPerson = (value: { from: SceneSource } | undefined) =>
  value?.from === 'person';

const touched = (layer: SceneLayer) =>
  [layer.kind, layer.effect, ...LAYER_KEYS.map((key) => layer[key])].some(
    (value) => byPerson(value as Known<unknown> | undefined),
  );

/** A value read again: a person's stays, anything else gives way to the reading. */
const reread = <T extends { from: SceneSource }>(
  had: T | undefined,
  read: T | undefined,
): T | undefined => (byPerson(had) ? had : (read ?? had));

/** A list read again by id: a person's stay; the reading's come in but those a person took out; the rest give way, or stay if the reading has none. */
function rereadList<T extends { id: string; from: SceneSource }>(
  had: T[] | undefined,
  read: T[] | undefined,
  out: Set<string>,
): T[] {
  const kept = (had ?? []).filter(byPerson);
  const ids = new Set(kept.map((each) => each.id));
  return [
    ...kept,
    ...(read ?? (had ?? []).filter((each) => !byPerson(each))).filter(
      (each) => !ids.has(each.id) && !out.has(each.id),
    ),
  ];
}

function rereadLayer(had: SceneLayer, read: SceneLayer): SceneLayer {
  return defined({
    ...read,
    kind: reread(had.kind, read.kind) as SceneLayer['kind'],
    effect: reread(had.effect, read.effect),
    ...(Object.fromEntries(
      LAYER_KEYS.map((key) => [key, reread(had[key], read[key])]),
    ) as Omit<SceneLayer, 'id' | 'kind' | 'effect'>),
  });
}

const same = (a: Scene | undefined, b: Scene | undefined) =>
  stableStringify(a ?? {}) === stableStringify(b ?? {});

const withScene = (
  photo: PhotoDocument,
  scene: Scene,
  label: string,
): Omit<Edit<never>, 'result'> => ({
  label,
  steps: photo.steps,
  selection: photo.selection,
  scene,
});

/** What a check threw, as a problem; anything else thrown again. */
function problemOf(error: unknown): SceneProblem {
  if (error instanceof Bad) return { problem: error.message };
  throw error;
}

/**
 * The scene as read from the photo (by the engine's models and
 * measurements), put in: each value replaces what was there unless a
 * person set it; layers, vanishing points and lights are matched by id,
 * those a person took out stay out, and layers the reading no longer has
 * go unless a person corrected them. `assets` are its mattes' pixels, by
 * asset id. One undo; null when nothing changes, a problem when the
 * reading has a bad value.
 */
export function readScene(
  photo: PhotoDocument,
  reading: Scene,
  assets?: Record<string, Blob>,
): Edit<true> | SceneProblem | null {
  let read: Scene;
  try {
    read = checked(reading, true);
  } catch (error) {
    return problemOf(error);
  }
  const had = photo.scene ?? {};
  const out = new Set(
    (had.removed ?? [])
      .filter((each) => each.by === 'person')
      .map((each) => each.id),
  );
  const before = new Map((had.layers ?? []).map((layer) => [layer.id, layer]));
  const readLayers = (read.layers ?? []).filter((layer) => !out.has(layer.id));
  const readIds = new Set(readLayers.map((layer) => layer.id));
  const layers = [
    ...readLayers.map((layer) => {
      const was = before.get(layer.id);
      return was ? rereadLayer(was, layer) : layer;
    }),
    ...(had.layers ?? []).filter(
      (layer) => !readIds.has(layer.id) && touched(layer),
    ),
  ];
  const camera: SceneCamera = {};
  for (const key of CAMERA_KEYS) {
    Object.assign(camera, {
      [key]: reread(had.camera?.[key], read.camera?.[key]),
    });
  }
  const traces: CameraTraces = {};
  for (const key of TRACE_KEYS) {
    Object.assign(traces, {
      [key]: reread(had.camera?.traces?.[key], read.camera?.traces?.[key]),
    });
  }
  camera.traces = defined(traces);
  if (!Object.keys(camera.traces).length) delete camera.traces;
  const vanishing = rereadList(
    had.camera?.vanishing,
    read.camera?.vanishing,
    out,
  );
  if (vanishing.length) camera.vanishing = vanishing;
  const scene = tidy({
    camera,
    lights: rereadList(had.lights, read.lights, out),
    layers,
    removed: had.removed,
  });
  if (same(scene, had)) return null;
  return {
    ...withScene(photo, scene, 'Read the scene'),
    ...(assets && Object.keys(assets).length ? { assets } : {}),
    result: true,
  };
}

/** A camera value given plainly; null says there is none. */
type CameraFix = {
  [K in keyof typeof CAMERA]?: NonNullable<SceneCamera[K]>['value'];
} & {
  traces?: {
    [K in keyof CameraTraces]?: NonNullable<CameraTraces[K]>['value'];
  };
  /** Vanishing points moved (by `id`) or added (no `id`). */
  vanishing?: (VanishingPoint & { id?: string })[];
};

/** A layer's values given plainly: one with an `id` corrected, one without added (its `kind` and `name` then needed). */
export type SceneLayerFix = {
  id?: string;
  kind?: SceneLayerKind;
  effect?: SceneEffect;
} & {
  [K in keyof typeof LAYER]?: NonNullable<SceneLayer[K]>['value'];
};

export type SceneFix = {
  /** Who says so: a person (the default), or the agent's own judgement. */
  by?: 'person' | 'agent';
  /** How sure, 0–1; 1 when left out. */
  sure?: number;
  camera?: CameraFix;
  /** Lights moved (by `id`) or added (no `id`). */
  lights?: (SceneLight & { id?: string })[];
  layers?: SceneLayerFix[];
};

/**
 * The scene corrected by hand or by the agent: the horizon or a vanishing
 * point dragged, a camera value set (or to none, null), a light, a layer's
 * edge, name, depth or material set, a layer added. `key` and `live` go on
 * the edit (a drag is one undo while it goes). The ids of what it added;
 * null when nothing changes or something it names by id is not there; a
 * problem when a value is bad.
 */
export function fixScene(
  photo: PhotoDocument,
  fix: SceneFix,
  options: { key?: string; live?: boolean } = {},
): Edit<string[]> | SceneProblem | null {
  const had = photo.scene ?? {};
  const added: string[] = [];
  const said = <T>(value: T): Known<T> => ({
    value,
    sure: fix.sure ?? 1,
    from: fix.by ?? 'person',
  });
  let scene: Scene;
  try {
    number(fix.sure ?? 1, 'sure', 0, 1);
    if (fix.by !== undefined && fix.by !== 'person' && fix.by !== 'agent') {
      fail('by is a person or the agent');
    }
    const camera: SceneCamera = { ...had.camera };
    for (const key of CAMERA_KEYS) {
      const value = fix.camera?.[key];
      if (value === undefined) continue;
      Object.assign(camera, { [key]: CAMERA[key](said(value)) });
    }
    if (fix.camera?.traces) {
      const traces: CameraTraces = { ...camera.traces };
      for (const key of TRACE_KEYS) {
        const value = fix.camera.traces[key];
        if (value === undefined) continue;
        Object.assign(traces, { [key]: TRACES[key](said(value)) });
      }
      camera.traces = traces;
    }
    const byIds = <T extends { id: string }>(
      list: T[] | undefined,
      given: ({ id?: string } & object)[] | undefined,
      make: (value: object) => Omit<T, 'id'>,
    ): T[] | null => {
      const next = [...(list ?? [])];
      for (const { id, ...value } of given ?? []) {
        const at = id ? next.findIndex((each) => each.id === id) : -1;
        if (id && at < 0) return null;
        const one = { ...make(value), id: id ?? crypto.randomUUID() } as T;
        if (at >= 0) next[at] = one;
        else {
          next.push(one);
          added.push(one.id);
        }
      }
      return next;
    };
    const vanishing = byIds(camera.vanishing, fix.camera?.vanishing, (value) =>
      known(said(value), 'vanishing', vanishingPoint),
    );
    const lights = byIds(had.lights, fix.lights, (value) =>
      known(said(value), 'light', light),
    );
    if (!vanishing || !lights) return null;
    if (vanishing.length) camera.vanishing = vanishing;
    const layers = [...(had.layers ?? [])];
    for (const { id, kind, effect, ...values } of fix.layers ?? []) {
      const set: Partial<SceneLayer> = defined({
        kind:
          kind === undefined
            ? undefined
            : known(said(kind), 'kind', (v) => oneOf(v, KINDS, 'kind')),
        effect: effect === undefined ? undefined : effectOf(said(effect)),
        ...(Object.fromEntries(
          LAYER_KEYS.map((key) => [
            key,
            values[key] === undefined
              ? undefined
              : LAYER[key](said(values[key])),
          ]),
        ) as Partial<SceneLayer>),
      });
      if (set.of && !layers.some((layer) => layer.id === set.of?.value)) {
        fail(`of names no layer: ${set.of.value}`);
      }
      if (id) {
        const at = layers.findIndex((layer) => layer.id === id);
        if (at < 0) return null;
        layers[at] = { ...layers[at], ...set };
      } else {
        if (!set.kind || !set.name) fail('a new layer needs a kind and a name');
        const layer = { id: crypto.randomUUID(), ...set } as SceneLayer;
        layers.push(layer);
        added.push(layer.id);
      }
    }
    scene = tidy({ camera, lights, layers, removed: had.removed });
  } catch (error) {
    return problemOf(error);
  }
  if (same(scene, had)) return null;
  return {
    ...withScene(
      photo,
      scene,
      added.length ? 'Add to the scene' : 'Correct the scene',
    ),
    ...defined({ key: options.key, live: options.live || undefined }),
    result: added,
  };
}

/**
 * Layers, vanishing points or lights taken out of the scene by id, by a
 * person (the default) or the agent, with the effects a layer leaves on
 * others and theirs after them. A person's stay out when the scene is read
 * again. Only the reading changes, not the pixels. Null when none of them
 * is there.
 */
export function removeFromScene(
  photo: PhotoDocument,
  ids: string[],
  by: SceneSource = 'person',
): Edit<true> | null {
  const had = photo.scene ?? {};
  const gone = new Set(ids);
  let layers = had.layers ?? [];
  // The effects of what goes, and theirs.
  for (;;) {
    const more = layers.filter(
      (layer) => !gone.has(layer.id) && layer.of && gone.has(layer.of.value),
    );
    if (!more.length) break;
    for (const layer of more) gone.add(layer.id);
  }
  const there = new Set([
    ...layers.map((layer) => layer.id),
    ...(had.camera?.vanishing ?? []).map((point) => point.id),
    ...(had.lights ?? []).map((one) => one.id),
  ]);
  const taken = [...gone].filter((id) => there.has(id));
  if (!taken.length) return null;
  layers = layers.filter((layer) => !gone.has(layer.id));
  const vanishing = (had.camera?.vanishing ?? []).filter(
    (point) => !gone.has(point.id),
  );
  const camera = defined({
    ...had.camera,
    vanishing: vanishing.length ? vanishing : undefined,
  });
  const removed = [
    ...(had.removed ?? []).filter((each) => !gone.has(each.id)),
    ...taken.map((id) => ({ id, by })),
  ];
  const scene = tidy({
    camera,
    lights: (had.lights ?? []).filter((one) => !gone.has(one.id)),
    layers,
    removed,
  });
  return {
    ...withScene(photo, scene, 'Remove from the scene'),
    result: true,
  };
}

/** The assets a scene holds: its layers' mattes. */
export const sceneAssets = (scene: Scene | undefined): string[] =>
  (scene?.layers ?? []).flatMap((layer) =>
    layer.matte ? [layer.matte.value] : [],
  );
