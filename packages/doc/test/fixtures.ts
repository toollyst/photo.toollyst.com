import {
  BODY_POINT_COUNT,
  type FormValues,
  JOINTS,
  type LevelCounts,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import {
  addLayer,
  type Edit,
  type PhotoDocument,
  patternsToWrite,
  settle,
} from '../src';

/** A photo with nothing done to it. */
export const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

/** The document an edit leaves, settled as the editor's store does. Throws when there is nothing to do. */
export function after<R>(photo: PhotoDocument, edit: Edit<R> | null) {
  if (!edit) throw new Error('nothing to do');
  return settle(photo, edit);
}

/**
 * A manual layer (`layer:<kind>`) added with nothing selected, so it goes
 * on top on a layer of its own; `onSelected`, where the selection puts it.
 * The layer is named `name`, else for its tool. The document after, and
 * the new step's id.
 */
export function layered(
  photo: PhotoDocument,
  toolId: string,
  {
    values,
    name = getTool(toolId)?.name ?? toolId,
    onSelected = false,
  }: { values?: FormValues; name?: string; onSelected?: boolean } = {},
): { photo: PhotoDocument; id: string } {
  const from: PhotoDocument = onSelected
    ? photo
    : { ...photo, selection: { kind: 'output' } };
  const edit = addLayer(from, { toolId, values, name }, []);
  if (!edit) throw new Error('nothing to do');
  return { photo: settle(photo, edit), id: edit.result };
}

/** `layered`'s document alone. */
export const add = (...args: Parameters<typeof layered>) =>
  layered(...args).photo;

/** The tools of the photo's steps, in order. */
export const tools = (photo: PhotoDocument) =>
  photo.steps.map((step) => step.toolId);

/**
 * A face's kept points (`facePoints`) for a face centred at `x`, `y` (0–1),
 * `size` wide: an oval outline, two eyes, lips, a nose, brows and nostrils, as a
 * model finds them.
 */
export function faceAt(x: number, y: number, size = 0.3): number[] {
  const ring = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    count: number,
    start: number,
  ) =>
    Array.from({ length: count }, (_, i) => {
      const t = start + (i / count) * Math.PI * 2;
      return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry];
    }).flat();
  const a = size / 2;
  return [
    ...ring(x, y, a, a * 1.3, 36, -Math.PI / 2),
    ...ring(x - a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, Math.PI),
    ...ring(x + a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, 0),
    ...ring(x, y + a * 0.65, a * 0.33, a * 0.1, 20, Math.PI),
    x,
    y + a * 0.15,
    ...ring(x - a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, Math.PI),
    ...ring(x + a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, 0),
    ...ring(x, y + a * 0.25, a * 0.12, a * 0.05, 8, Math.PI),
  ].map((n) => Math.round(n * 10000) / 10000);
}

/**
 * A body's 33 points as the pose model gives them: someone standing with
 * the middle of their shoulders at `x`, their head at `top`, `height` tall
 * (0–1 of the picture). Points the reshaping doesn't use sit at the chest.
 */
export function bodyAt(x: number, top: number, height: number): number[] {
  const at = (dx: number, dy: number) => [x + dx * height, top + dy * height];
  const joints: Record<keyof typeof JOINTS, number[]> = {
    nose: at(0, 0.05),
    leftShoulder: at(0.12, 0.18),
    rightShoulder: at(-0.12, 0.18),
    leftElbow: at(0.15, 0.36),
    rightElbow: at(-0.15, 0.36),
    leftWrist: at(0.16, 0.52),
    rightWrist: at(-0.16, 0.52),
    leftHip: at(0.06, 0.5),
    rightHip: at(-0.06, 0.5),
    leftKnee: at(0.06, 0.72),
    rightKnee: at(-0.06, 0.72),
    leftAnkle: at(0.06, 0.95),
    rightAnkle: at(-0.06, 0.95),
  };
  const points: number[] = [];
  for (let i = 0; i < BODY_POINT_COUNT; i++) points.push(...at(0, 0.3));
  for (const [name, [px, py]] of Object.entries(joints)) {
    const i = JOINTS[name as keyof typeof JOINTS];
    points[i * 2] = px;
    points[i * 2 + 1] = py;
  }
  return points.map((n) => Math.round(n * 10000) / 10000);
}

/** A picture's counted levels, every channel the same, from the pixels at each level. */
export function levelsAt(at: Record<number, number>): LevelCounts {
  const bins = new Uint32Array(256);
  for (const [level, count] of Object.entries(at)) bins[Number(level)] = count;
  const shown = Object.values(at).reduce((sum, count) => sum + count, 0);
  return {
    luma: bins,
    red: bins,
    green: bins,
    blue: bins,
    shown,
    read: shown,
    shadows: at[0] ?? 0,
    highlights: at[255] ?? 0,
  };
}

/** How a Photoshop file says built-in patterns: none of these tests has a picture's. */
export const drawnPatterns = patternsToWrite(new Map()).use;
