import { clamp } from './geometry';
import type { LiquifyMode, Stroke } from './types';

/*
 * Brush strokes as they are stored (masks, retouching, liquify, painted
 * selections): made valid and bounded.
 */

const HEX = /^#[0-9a-f]{6}$/i;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

const isPoint = (value: unknown): value is { x: number; y: number } =>
  typeof value === 'object' &&
  value !== null &&
  Number.isFinite((value as Record<string, unknown>).x) &&
  Number.isFinite((value as Record<string, unknown>).y);

/** Brush strokes kept per step, and points per stroke. Enough for real masks, bounded for storage. */
export const MAX_STROKES = 300;
export const MAX_POINTS = 4000;

/** What a liquify stroke can do (`LiquifyMode`). */
export const LIQUIFY_MODES: readonly LiquifyMode[] = [
  'push',
  'bloat',
  'pucker',
  'twirl',
  'restore',
];

/** A stored or given stroke, made valid; null when it can't be. */
export function normalizeStroke(value: unknown): Stroke | null {
  if (typeof value !== 'object' || value === null) return null;
  const { erase, size, points, color, soft, from, mode, strength } =
    value as Record<string, unknown>;
  if (!Array.isArray(points) || !Number.isFinite(size)) return null;
  const xy = points
    .slice(0, MAX_POINTS * 2)
    .filter((n): n is number => Number.isFinite(n))
    .map((n) => round4(clamp(n, -0.5, 1.5)));
  if (xy.length < 2) return null;
  return {
    erase: erase === true,
    size: clamp(size as number, 0.1, 100),
    points: xy.length % 2 ? xy.slice(0, -1) : xy,
    ...(typeof color === 'string' && HEX.test(color) ? { color } : {}),
    ...(Number.isFinite(soft) && (soft as number) > 0
      ? { soft: clamp(soft as number, 0, 100) }
      : {}),
    ...(isPoint(from)
      ? {
          from: {
            x: round4(clamp(from.x, -0.5, 1.5)),
            y: round4(clamp(from.y, -0.5, 1.5)),
          },
        }
      : {}),
    ...(LIQUIFY_MODES.includes(mode as LiquifyMode)
      ? { mode: mode as LiquifyMode }
      : {}),
    ...(Number.isFinite(strength)
      ? { strength: clamp(strength as number, 1, 100) }
      : {}),
  };
}
