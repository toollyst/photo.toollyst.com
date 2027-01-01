import { isTip, tipAsset } from '../brush/brush-tip';
import { PATTERNS, type PatternName } from '../paint/pattern';
import { clamp } from '../place/geometry';
import type {
  Brush,
  BrushBlend,
  BrushTexture,
  CloneTransform,
  DualBlend,
  LiquifyMode,
  RubMode,
  Stroke,
  TextureMode,
  ToneMode,
  ToneRange,
} from '../types';

/*
 * Brush strokes as they are stored (masks, retouching, liquify, painted
 * selections): made valid. Every stroke and every point is kept (RT-139,
 * the user, 2026-10-25): Photoshop paints pixels and has no count, so a
 * layer keeps all its strokes as values, and the render worker draws
 * only a new one over what the earlier ones drew (`render/strokes/stroke-cache.ts`).
 */

const HEX = /^#[0-9a-f]{6}$/i;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

const isPoint = (value: unknown): value is { x: number; y: number } =>
  typeof value === 'object' &&
  value !== null &&
  Number.isFinite((value as Record<string, unknown>).x) &&
  Number.isFinite((value as Record<string, unknown>).y);

/**
 * A stroke's width, in % of the picture's shorter side, at least and at
 * most: under 1 px on the largest picture (0.3 px of a 300,000 px side)
 * and 5000 px even on a 1 px one, so the brush is never smaller than
 * Photoshop's (1–5000 px) on any picture.
 */
export const STROKE_SIZE = { min: 0.0001, max: 500_000 } as const;

/** What a liquify stroke can do (`LiquifyMode`). */
export const LIQUIFY_MODES: readonly LiquifyMode[] = [
  'push',
  'bloat',
  'pucker',
  'twirl',
  'restore',
  'smooth',
  'untwirl',
  'push-left',
  'push-right',
  'freeze',
  'thaw',
  'invert',
];

/** What a stroke that rubs the picture can do. */
export const RUB_MODES: readonly RubMode[] = ['smudge', 'blur', 'sharpen'];

/** What a dodge and burn stroke can do, and to which tones. */
export const TONE_MODES: readonly ToneMode[] = [
  'dodge',
  'burn',
  'desaturate',
  'saturate',
];
export const TONE_RANGES: readonly ToneRange[] = [
  'shadows',
  'midtones',
  'highlights',
];

/** Brush settings and their ranges: [min, max]. */
const BRUSH_NUMBERS = {
  hardness: [0, 100],
  spacing: [1, 1000],
  roundness: [1, 100],
  angle: [-360, 360],
  opacity: [0, 100],
  flow: [0, 100],
  sizeJitter: [0, 100],
  minSize: [0, 100],
  angleJitter: [0, 100],
  roundnessJitter: [0, 100],
  fade: [0, 9999],
  tilt: [0, 100],
  taperIn: [0, 2000],
  taperOut: [0, 2000],
  scatter: [0, 1000],
  count: [1, 16],
  hueJitter: [0, 100],
  saturationJitter: [0, 100],
  brightnessJitter: [0, 100],
  colorJitter: [0, 100],
  opacityJitter: [0, 100],
  flowJitter: [0, 100],
  textureScale: [0.1, 100],
  textureDepth: [0, 100],
  textureBrightness: [-150, 150],
  textureContrast: [-50, 100],
  textureDepthJitter: [0, 100],
  textureMinDepth: [0, 100],
  purity: [-100, 100],
  smoothing: [0, 100],
  patternSize: [0.5, 100],
  patternAngle: [-180, 180],
  wet: [0, 100],
  load: [0, 100],
  mix: [0, 100],
  dualSize: [1, 500],
  dualSpacing: [1, 1000],
  dualScatter: [0, 1000],
  dualCount: [1, 16],
  madeSize: [1, 5000],
  grainWide: [1, 50_000],
} as const satisfies Partial<Record<keyof Brush, readonly [number, number]>>;

const BRUSH_FLAGS = [
  'aliased',
  'pressureSize',
  'pressureOpacity',
  'follow',
  'wetEdges',
  'mixer',
  'sampleAll',
  'dirty',
  'flipX',
  'flipY',
  'flipXJitter',
  'flipYJitter',
  'dual',
  'scatterBoth',
  'textureInvert',
  'textureEachTip',
  'noise',
] as const satisfies readonly (keyof Brush)[];

export const DUAL_BLENDS: readonly DualBlend[] = [
  'multiply',
  'darken',
  'color-burn',
  'linear-burn',
  'hard-mix',
];

export const BRUSH_TEXTURES: readonly BrushTexture[] = [
  'noise',
  'canvas',
  'paper',
  ...PATTERNS,
];

export const TEXTURE_MODES: readonly TextureMode[] = [
  'multiply',
  'subtract',
  'darken',
  'overlay',
  'color-dodge',
  'color-burn',
  'linear-burn',
  'hard-mix',
  'height',
  'linear-height',
];

export const BRUSH_BLENDS: readonly BrushBlend[] = [
  'normal',
  'behind',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
];

/** A brush made valid: only the settings it has, each in its range. */
export function normalizeBrush(value: unknown): Brush | null {
  if (typeof value !== 'object' || value === null) return null;
  const given = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, [min, max]] of Object.entries(BRUSH_NUMBERS)) {
    const n = given[key];
    if (typeof n === 'number' && Number.isFinite(n))
      out[key] = round4(clamp(n, min, max));
  }
  for (const key of ['count', 'dualCount'] as const) {
    if (out[key] !== undefined) out[key] = Math.round(out[key] as number);
  }
  for (const key of ['tip', 'dualTip'] as const) {
    if (isTip(given[key])) out[key] = given[key];
  }
  if (
    DUAL_BLENDS.includes(given.dualBlend as DualBlend) &&
    given.dualBlend !== 'multiply'
  )
    out.dualBlend = given.dualBlend;
  for (const key of BRUSH_FLAGS) if (given[key] === true) out[key] = true;
  if (typeof given.secondColor === 'string' && HEX.test(given.secondColor))
    out.secondColor = given.secondColor;
  if (PATTERNS.includes(given.pattern as PatternName)) {
    out.pattern = given.pattern;
    for (const key of ['patternColor', 'patternBackground'] as const) {
      const color = given[key];
      if (
        typeof color === 'string' &&
        (HEX.test(color) || color === 'transparent')
      )
        out[key] = color;
    }
  }
  if (
    BRUSH_TEXTURES.includes(given.texture as BrushTexture) ||
    (typeof given.texture === 'string' && tipAsset(given.texture))
  )
    out.texture = given.texture;
  if (
    TEXTURE_MODES.includes(given.textureMode as TextureMode) &&
    given.textureMode !== 'multiply'
  )
    out.textureMode = given.textureMode;
  if (
    BRUSH_BLENDS.includes(given.blend as BrushBlend) &&
    given.blend !== 'normal'
  )
    out.blend = given.blend;
  return out as Brush;
}

/** A copying stroke's source transform, kept only when it changes something. */
function cloneTransformOf(value: unknown): { fromTransform?: CloneTransform } {
  if (typeof value !== 'object' || value === null) return {};
  const raw = value as Record<string, unknown>;
  const percent = (key: string) => {
    const n = Number(raw[key]);
    if (!Number.isFinite(n)) return 100;
    // Never flat: at least 1% either way.
    const size = clamp(Math.abs(n), 1, 1000);
    return round4(n < 0 ? -size : size);
  };
  const turn = Number(raw.angle);
  const transform = {
    width: percent('width'),
    height: percent('height'),
    angle: Number.isFinite(turn)
      ? round4((((turn % 360) + 540) % 360) - 180)
      : 0,
  };
  return transform.width === 100 &&
    transform.height === 100 &&
    transform.angle === 0
    ? {}
    : { fromTransform: transform };
}

/**
 * A stored or given stroke, made valid; null when it can't be. Its points
 * are kept within `reach` of a box, or where they are on the picture
 * (`anywhere`), past it too: as closely as what moves the picture leaves
 * them (a crop, a turn), so they are back where they were with it.
 */
export function normalizeStroke(
  value: unknown,
  reach: readonly [number, number] | 'anywhere' = 'anywhere',
): Stroke | null {
  if (typeof value !== 'object' || value === null) return null;
  const {
    erase,
    size,
    points,
    color,
    soft,
    from,
    found,
    fromTransform,
    tone,
    range,
    rub,
    mode,
    strength,
    cover,
    pressure,
    tilt,
    brush,
    autoMask,
    sampleOnce,
    autoMaskUnder,
    contiguous,
  } = value as Record<string, unknown>;
  if (!Array.isArray(points) || !Number.isFinite(size)) return null;
  const place = (n: number) =>
    reach === 'anywhere'
      ? Math.round(n * 1e6) / 1e6
      : round4(clamp(n, reach[0], reach[1]));
  const xy = points.filter((n): n is number => Number.isFinite(n)).map(place);
  if (xy.length < 2) return null;
  const pairs = Math.floor(xy.length / 2);
  const pressed = Array.isArray(pressure)
    ? pressure
        .slice(0, pairs)
        .map((n) => (Number.isFinite(n) ? round4(clamp(n as number, 0, 1)) : 1))
    : [];
  const leans = Array.isArray(tilt)
    ? tilt
        .slice(0, pairs * 2)
        .map((n) =>
          Number.isFinite(n) ? round4(clamp(n as number, -1, 1)) : 0,
        )
    : [];
  const tip = normalizeBrush(brush);
  return {
    erase: erase === true,
    size: clamp(size as number, STROKE_SIZE.min, STROKE_SIZE.max),
    points: xy.length % 2 ? xy.slice(0, -1) : xy,
    ...(typeof color === 'string' && HEX.test(color) ? { color } : {}),
    ...(Number.isFinite(soft) && (soft as number) > 0
      ? { soft: clamp(soft as number, 0, 100) }
      : {}),
    ...(isPoint(from)
      ? {
          from: {
            x: place(from.x),
            y: place(from.y),
          },
        }
      : {}),
    ...(isPoint(from) && Number.isInteger(found) && (found as number) > 0
      ? { found: found as number }
      : {}),
    ...(isPoint(from) ? cloneTransformOf(fromTransform) : {}),
    ...(TONE_MODES.includes(tone as ToneMode)
      ? { tone: tone as ToneMode }
      : {}),
    ...(TONE_RANGES.includes(range as ToneRange)
      ? { range: range as ToneRange }
      : {}),
    ...(RUB_MODES.includes(rub as RubMode) ? { rub: rub as RubMode } : {}),
    ...(LIQUIFY_MODES.includes(mode as LiquifyMode)
      ? { mode: mode as LiquifyMode }
      : {}),
    ...(Number.isFinite(strength)
      ? { strength: clamp(strength as number, 1, 100) }
      : {}),
    ...(Number.isFinite(cover) && (cover as number) < 100
      ? { cover: Math.max(1, cover as number) }
      : {}),
    ...(pressed.length === pairs ? { pressure: pressed } : {}),
    ...(leans.length === pairs * 2 ? { tilt: leans } : {}),
    ...(tip ? { brush: tip } : {}),
    ...(Number.isFinite(autoMask)
      ? { autoMask: clamp(autoMask as number, 1, 100) }
      : {}),
    ...(Number.isFinite(autoMask) && sampleOnce === true
      ? { sampleOnce: true }
      : {}),
    ...(Number.isFinite(autoMask) && autoMaskUnder === true
      ? { autoMaskUnder: true }
      : {}),
    ...(Number.isFinite(autoMask) && contiguous === true
      ? { contiguous: true }
      : {}),
  };
}
