import type { PhotoDocument } from './document';
import type { Edit } from './edit';

/*
 * The scene a photo shows, read as an expert reads it before editing: the
 * camera (its lens, horizon and vanishing points, field of view, focus,
 * exposure, the traces it leaves on the pixels, the light) and the scene's
 * layers (surfaces, objects, and what one leaves on another: a shadow, a
 * reflection, haze). Every value says how sure it is and where it came
 * from. Kept with the document and never drawn: the engine reads it in,
 * a person or the agent corrects it, and the edits that complete, add or
 * remove things in the photo read it. What a person set stays when the
 * scene is read again. Each edit one undo.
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

/** A point on the photo, 0–1 of its width and height; may lie far outside it (a vanishing point). */
export type ScenePoint = { x: number; y: number };

/** The traces the camera left on every pixel, found in flat parts of the photo. */
export type CameraTraces = {
  /** The noise's standard deviation per channel, 0–1 of full scale. */
  noise?: Known<{ r: number; g: number; b: number }>;
  /** JPEG compression: its quality (0–100) and block size in pixels (0 when none shows). */
  compression?: Known<{ quality: number; block: number }>;
  /** Sharpening: how much (%) and its radius in the photo's pixels. */
  sharpening?: Known<{ amount: number; radius: number }>;
  /** Vignetting: −1–1 (below 0 darker corners) and where it starts, 0–1 from the middle. */
  vignette?: Known<{ amount: number; midpoint: number }>;
};

/** What the light was: where it came from, how soft, its color. */
export type SceneLight = {
  /**
   * Around the camera, in degrees: 0 from behind the camera, 90 from the
   * right, 180 from in front of it (back light), 270 from the left.
   */
  azimuth: number;
  /** Degrees above the horizon. */
  altitude: number;
  /** 0 hard (direct sun) to 1 soft (overcast). */
  softness: number;
  kelvin?: number;
  /** What it was told by: the shadows, the sun's place (where and when it was taken), the sky. */
  basis: 'shadows' | 'sun' | 'sky';
};

export type SceneCamera = {
  /** 35 mm equivalent focal length in mm, radial distortion (k1), and the lens profile if known. */
  lens?: Known<{ focal?: number; distortion?: number; profile?: string }>;
  /** The horizon: where it meets the left and right edges, 0–1 down the photo (outside when it is off the picture). */
  horizon?: Known<{ left: number; right: number }>;
  vanishing?: (Known<ScenePoint> & { id: string })[];
  /** The horizontal field of view, in degrees. */
  fov?: Known<number>;
  /** The distance in focus and the nearest and farthest sharp, in the scene's depth unit. */
  focus?: Known<{ distance: number; near: number; far: number }>;
  exposure?: Known<{
    ev?: number;
    iso?: number;
    shutter?: number;
    aperture?: number;
  }>;
  traces?: CameraTraces;
  light?: Known<SceneLight>;
};

/** A surface (ground, wall, sky), an object (a person, a car, a hedge), or what one leaves on another. */
export type SceneLayerKind = 'surface' | 'object' | 'effect';

export type SceneEffect = 'shadow' | 'reflection' | 'haze' | 'glow';

export type SceneLayer = {
  id: string;
  kind: SceneLayerKind;
  name: Known<string>;
  /** An effect layer: what it is and the layer it comes from. */
  effect?: SceneEffect;
  of?: string;
  /** How far it is, nearest to farthest, in the scene's depth unit. */
  depth?: Known<{ near: number; far: number }>;
  /** What it is made of, the size of its structure (clumps, grain) in the photo's pixels and its direction in degrees. */
  material?: Known<{ name: string; grain?: number; direction?: number }>;
  /** Where it is: an asset of its coverage, 0–1, soft at its edges. */
  matte?: Known<string>;
  /** A plane's homography, 3 × 3 row by row: the photo (0–1) to the plane laid flat (0–1). */
  plane?: Known<number[]>;
  /** Where it touches the ground. */
  ground?: Known<ScenePoint[]>;
  /** Its place front to back: higher hides lower where they meet; equal ones stand side by side. */
  order?: Known<number>;
};

export type Scene = {
  /** The unit of the depths and the focus: metres, or only relative. */
  depthIn?: 'm' | 'relative';
  camera?: SceneCamera;
  layers?: SceneLayer[];
};

/** The scene's values that a layer holds, each one corrected on its own. */
const LAYER_VALUES = [
  'name',
  'depth',
  'material',
  'matte',
  'plane',
  'ground',
  'order',
] as const;
type LayerValue = (typeof LAYER_VALUES)[number];

const CAMERA_VALUES = [
  'lens',
  'horizon',
  'fov',
  'focus',
  'exposure',
  'light',
] as const;
type CameraValue = (typeof CAMERA_VALUES)[number];

const TRACES = ['noise', 'compression', 'sharpening', 'vignette'] as const;

const byPerson = (known: { from: SceneSource } | undefined) =>
  known?.from === 'person';

/** A value read again: a person's stays, anything else gives way to the reading. */
const reread = <T extends { from: SceneSource }>(
  had: T | undefined,
  read: T | undefined,
): T | undefined => (byPerson(had) ? had : (read ?? had));

const touched = (layer: SceneLayer) =>
  LAYER_VALUES.some((key) => byPerson(layer[key]));

/** Leaves out keys whose value is undefined, so equal scenes compare equal. */
const defined = <T extends object>(object: T): T =>
  Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined),
  ) as T;

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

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

function rereadCamera(had: SceneCamera, read: SceneCamera): SceneCamera {
  const kept = (had.vanishing ?? []).filter(byPerson);
  const keptIds = new Set(kept.map((point) => point.id));
  const traces = defined(
    Object.fromEntries(
      TRACES.map((key) => [key, reread(had.traces?.[key], read.traces?.[key])]),
    ) as CameraTraces,
  );
  const vanishing = [
    ...kept,
    ...(
      read.vanishing ?? (had.vanishing ?? []).filter((p) => !byPerson(p))
    ).filter((point) => !keptIds.has(point.id)),
  ];
  return defined({
    ...(Object.fromEntries(
      CAMERA_VALUES.map((key) => [key, reread(had[key], read[key])]),
    ) as SceneCamera),
    ...(vanishing.length ? { vanishing } : {}),
    ...(Object.keys(traces).length ? { traces } : {}),
  });
}

function rereadLayer(had: SceneLayer, read: SceneLayer): SceneLayer {
  return defined({
    ...read,
    ...(Object.fromEntries(
      LAYER_VALUES.map((key) => [key, reread(had[key], read[key])]),
    ) as Pick<SceneLayer, LayerValue>),
  }) as SceneLayer;
}

/**
 * The scene as read from the photo (by the engine's models and
 * measurements), put in: each value replaces what was there unless a
 * person set it; layers are matched by id, and those the reading no
 * longer has go unless a person corrected them. One undo; null when
 * nothing changes.
 */
export function readScene(
  photo: PhotoDocument,
  reading: Scene,
): Edit<true> | null {
  const had = photo.scene ?? {};
  const before = new Map((had.layers ?? []).map((layer) => [layer.id, layer]));
  const read = reading.layers ?? [];
  const readIds = new Set(read.map((layer) => layer.id));
  const layers = [
    ...read.map((layer) => {
      const was = before.get(layer.id);
      return was ? rereadLayer(was, layer) : layer;
    }),
    ...(had.layers ?? []).filter(
      (layer) => !readIds.has(layer.id) && touched(layer),
    ),
  ];
  const camera = rereadCamera(had.camera ?? {}, reading.camera ?? {});
  const scene = defined({
    depthIn: reading.depthIn ?? had.depthIn,
    ...(Object.keys(camera).length ? { camera } : {}),
    ...(layers.length ? { layers } : {}),
  });
  if (same(scene, had)) return null;
  return { ...withScene(photo, scene, 'Read the scene'), result: true };
}

/** A camera value given plainly, as a person or the agent sets it. */
type CameraFix = {
  [K in CameraValue]?: NonNullable<SceneCamera[K]>['value'];
} & {
  traces?: {
    [K in (typeof TRACES)[number]]?: NonNullable<CameraTraces[K]>['value'];
  };
  /** Vanishing points moved (by `id`) or added (no `id`). */
  vanishing?: (ScenePoint & { id?: string })[];
};

/** A layer's values given plainly: one with an `id` corrected, one without added (its `kind` and `name` then needed). */
export type SceneLayerFix = {
  id?: string;
  kind?: SceneLayerKind;
  effect?: SceneEffect;
  of?: string;
} & { [K in LayerValue]?: NonNullable<SceneLayer[K]>['value'] };

export type SceneFix = {
  /** Who says so: a person (the default), or the agent's own judgement. */
  by?: 'person' | 'agent';
  /** How sure, 0–1; 1 when left out. */
  sure?: number;
  depthIn?: Scene['depthIn'];
  camera?: CameraFix;
  layers?: SceneLayerFix[];
};

/**
 * The scene corrected by hand or by the agent: the horizon or a vanishing
 * point dragged, a layer's edge, name, depth or material set, a layer
 * added. What a person sets stays when the scene is read again. The ids
 * of what it added; null when nothing changes or a layer it names is not
 * there.
 */
export function fixScene(
  photo: PhotoDocument,
  fix: SceneFix,
): Edit<string[]> | null {
  const had = photo.scene ?? {};
  const known = <T>(value: T): Known<T> => ({
    value,
    sure: fix.sure ?? 1,
    from: fix.by ?? 'person',
  });
  const added: string[] = [];
  const camera: SceneCamera = { ...had.camera };
  for (const key of CAMERA_VALUES) {
    const value = fix.camera?.[key];
    if (value !== undefined) Object.assign(camera, { [key]: known(value) });
  }
  if (fix.camera?.traces) {
    const traces: CameraTraces = { ...camera.traces };
    for (const key of TRACES) {
      const value = fix.camera.traces[key];
      if (value !== undefined) Object.assign(traces, { [key]: known(value) });
    }
    camera.traces = traces;
  }
  if (fix.camera?.vanishing) {
    const points = [...(camera.vanishing ?? [])];
    for (const { id, x, y } of fix.camera.vanishing) {
      const at = id ? points.findIndex((point) => point.id === id) : -1;
      if (id && at < 0) return null;
      const point = { ...known({ x, y }), id: id ?? crypto.randomUUID() };
      if (at >= 0) points[at] = point;
      else {
        points.push(point);
        added.push(point.id);
      }
    }
    camera.vanishing = points;
  }
  const layers = [...(had.layers ?? [])];
  for (const { id, kind, effect, of, ...values } of fix.layers ?? []) {
    const set = Object.fromEntries(
      LAYER_VALUES.filter((key) => values[key] !== undefined).map((key) => [
        key,
        known(values[key]),
      ]),
    ) as Partial<SceneLayer>;
    const shape = defined({ kind, effect, of });
    if (id) {
      const at = layers.findIndex((layer) => layer.id === id);
      if (at < 0) return null;
      layers[at] = { ...layers[at], ...shape, ...set } as SceneLayer;
    } else {
      if (!kind || !set.name) return null;
      const layer = { id: crypto.randomUUID(), ...shape, ...set } as SceneLayer;
      layers.push(layer);
      added.push(layer.id);
    }
  }
  const scene = defined({
    depthIn: fix.depthIn ?? had.depthIn,
    ...(Object.keys(camera).length ? { camera } : {}),
    ...(layers.length ? { layers } : {}),
  });
  if (same(scene, had)) return null;
  return {
    ...withScene(
      photo,
      scene,
      added.length ? 'Add to the scene' : 'Correct the scene',
    ),
    result: added,
  };
}

/**
 * Layers or vanishing points taken out of the scene by id, with the
 * effects a layer taken out leaves on others. Only the reading changes,
 * not the pixels. Null when none of them is there.
 */
export function removeFromScene(
  photo: PhotoDocument,
  ids: string[],
): Edit<true> | null {
  const had = photo.scene ?? {};
  const gone = new Set(ids);
  const layers = (had.layers ?? []).filter(
    (layer) => !gone.has(layer.id) && !(layer.of && gone.has(layer.of)),
  );
  const vanishing = (had.camera?.vanishing ?? []).filter(
    (point) => !gone.has(point.id),
  );
  const { vanishing: _, ...rest } = had.camera ?? {};
  const camera = defined({
    ...rest,
    ...(vanishing.length ? { vanishing } : {}),
  });
  const scene = defined({
    depthIn: had.depthIn,
    ...(Object.keys(camera).length ? { camera } : {}),
    ...(layers.length ? { layers } : {}),
  });
  if (same(scene, had)) return null;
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

// Reading a kept scene: what is malformed is left out.

const SOURCES = new Set<SceneSource>(['model', 'measure', 'person', 'agent']);
const KINDS = new Set<SceneLayerKind>(['surface', 'object', 'effect']);
const EFFECTS = new Set<SceneEffect>(['shadow', 'reflection', 'haze', 'glow']);
const BASES = new Set(['shadows', 'sun', 'sky']);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
/** An object whose `need` keys are numbers and whose `may` keys, if there, are too. */
const numbers =
  (need: string[], may: string[] = []) =>
  (value: unknown) =>
    isObject(value) &&
    need.every((key) => finite(value[key])) &&
    may.every((key) => value[key] === undefined || finite(value[key]));
const point = numbers(['x', 'y']);

function knownOf<T>(
  kept: unknown,
  valid: (value: unknown) => boolean,
): Known<T> | undefined {
  if (
    !isObject(kept) ||
    !finite(kept.sure) ||
    kept.sure < 0 ||
    kept.sure > 1 ||
    !SOURCES.has(kept.from as SceneSource) ||
    !valid(kept.value)
  ) {
    return undefined;
  }
  return defined({
    value: kept.value as T,
    sure: kept.sure,
    from: kept.from as SceneSource,
    by: typeof kept.by === 'string' ? kept.by : undefined,
  });
}

const CAMERA_CHECKS: Record<CameraValue, (value: unknown) => boolean> = {
  lens: (value) =>
    numbers([], ['focal', 'distortion'])(value) &&
    isObject(value) &&
    (value.profile === undefined || typeof value.profile === 'string'),
  horizon: numbers(['left', 'right']),
  fov: finite,
  focus: numbers(['distance', 'near', 'far']),
  exposure: numbers([], ['ev', 'iso', 'shutter', 'aperture']),
  light: (value) =>
    numbers(['azimuth', 'altitude', 'softness'], ['kelvin'])(value) &&
    isObject(value) &&
    BASES.has(String(value.basis)),
};

const TRACE_CHECKS: Record<
  (typeof TRACES)[number],
  (value: unknown) => boolean
> = {
  noise: numbers(['r', 'g', 'b']),
  compression: numbers(['quality', 'block']),
  sharpening: numbers(['amount', 'radius']),
  vignette: numbers(['amount', 'midpoint']),
};

const LAYER_CHECKS: Record<LayerValue, (value: unknown) => boolean> = {
  name: (value) => typeof value === 'string' && value !== '',
  depth: numbers(['near', 'far']),
  material: (value) =>
    numbers([], ['grain', 'direction'])(value) &&
    isObject(value) &&
    typeof value.name === 'string',
  matte: (value) => typeof value === 'string' && value !== '',
  plane: (value) =>
    Array.isArray(value) && value.length === 9 && value.every(finite),
  ground: (value) => Array.isArray(value) && value.every(point),
  order: finite,
};

function cameraOf(kept: unknown): SceneCamera {
  if (!isObject(kept)) return {};
  const traces = isObject(kept.traces)
    ? defined(
        Object.fromEntries(
          TRACES.map((key) => [
            key,
            knownOf(
              (kept.traces as Record<string, unknown>)[key],
              TRACE_CHECKS[key],
            ),
          ]),
        ) as CameraTraces,
      )
    : {};
  const vanishing = Array.isArray(kept.vanishing)
    ? kept.vanishing.flatMap((each) => {
        const known = knownOf<ScenePoint>(each, point);
        return known && isObject(each) && typeof each.id === 'string'
          ? [{ ...known, id: each.id }]
          : [];
      })
    : [];
  return defined({
    ...(Object.fromEntries(
      CAMERA_VALUES.map((key) => [key, knownOf(kept[key], CAMERA_CHECKS[key])]),
    ) as SceneCamera),
    ...(vanishing.length ? { vanishing } : {}),
    ...(Object.keys(traces).length ? { traces } : {}),
  });
}

function layerOf(kept: unknown): SceneLayer | null {
  if (
    !isObject(kept) ||
    typeof kept.id !== 'string' ||
    !KINDS.has(kept.kind as SceneLayerKind)
  ) {
    return null;
  }
  const name = knownOf<string>(kept.name, LAYER_CHECKS.name);
  if (!name) return null;
  return defined({
    id: kept.id,
    kind: kept.kind as SceneLayerKind,
    effect: EFFECTS.has(kept.effect as SceneEffect)
      ? (kept.effect as SceneEffect)
      : undefined,
    of: typeof kept.of === 'string' ? kept.of : undefined,
    ...(Object.fromEntries(
      LAYER_VALUES.map((key) => [key, knownOf(kept[key], LAYER_CHECKS[key])]),
    ) as Pick<SceneLayer, LayerValue>),
    name,
  });
}

/** A kept scene as this version reads it: values that are malformed left out. */
export function sceneOf(kept: unknown): Scene {
  if (!isObject(kept)) return {};
  const camera = cameraOf(kept.camera);
  const layers = Array.isArray(kept.layers)
    ? kept.layers.flatMap((each) => layerOf(each) ?? [])
    : [];
  return defined({
    depthIn:
      kept.depthIn === 'm' || kept.depthIn === 'relative'
        ? kept.depthIn
        : undefined,
    ...(Object.keys(camera).length ? { camera } : {}),
    ...(layers.length ? { layers } : {}),
  });
}
