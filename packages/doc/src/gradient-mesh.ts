import {
  addMeshLine,
  type ColorMesh,
  flatColorMesh,
  getLayerSpec,
  layerKindOf,
  MAX_MESH_LINES,
  MIN_MESH_LINES,
  normalizeColorMesh,
  rgbOfHex,
} from '@photo/engine';

import { clipTo } from './clip';
import type { PhotoDocument } from './document';
import { chained, type Edit } from './edit';
import { addBoard, editStepProps } from './edits';

/*
 * Illustrator's gradient mesh as edits: Object › Create Gradient Mesh on a
 * shape or path (a mesh in its box, colored from its fill, lighter to the
 * middle or the edges as asked, clipped by the shape itself, which stays
 * hidden as the clip, so any outline keeps its exact edge), a point moved
 * or recolored, and lines added (the Mesh tool's click). Each one undo.
 */

export const GRADIENT_MESH_TOOL = 'layer:gradient-mesh';

/** Where Create Gradient Mesh puts its highlight, and how much white (0–100). */
export type MeshHighlight = { to: 'center' | 'edge'; amount: number };

const hex2 = (n: number) =>
  Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, '0');

/** `color` toward white by `share` (0–1). */
function lighter(color: string, share: number): string {
  const [r, g, b] = rgbOfHex(color);
  const to = (v: number) => v + (255 - v) * share;
  return `#${hex2(to(r))}${hex2(to(g))}${hex2(to(b))}`;
}

/** An even mesh of `color`, white toward the middle or the edges by `highlight`. */
export function highlightedMesh(
  columns: number,
  rows: number,
  color: string,
  highlight?: MeshHighlight,
): ColorMesh {
  const mesh = flatColorMesh(columns, rows, color);
  const amount = Math.min(100, Math.max(0, highlight?.amount ?? 0)) / 100;
  if (!highlight || !amount) return mesh;
  mesh.colors = mesh.colors.map((each, p) => {
    const u = (p % columns) / (columns - 1);
    const v = Math.floor(p / columns) / (rows - 1);
    // 0 in the middle, 1 at an edge.
    const out = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
    return lighter(each, amount * (highlight.to === 'center' ? 1 - out : out));
  });
  return mesh;
}

const lines = (n: number | undefined, fallback: number) =>
  Math.round(Math.min(MAX_MESH_LINES, Math.max(MIN_MESH_LINES, n ?? fallback)));

/**
 * Create Gradient Mesh on the shape or path `stepId`: a mesh of `columns`
 * × `rows` points on a layer of its own just above it, in its box, its
 * fill's color, clipped by the shape, which is hidden. The mesh step's id;
 * null when it is no shape or path.
 */
export function createGradientMesh(
  photo: PhotoDocument,
  stepId: string,
  {
    columns,
    rows,
    highlight,
  }: { columns?: number; rows?: number; highlight?: MeshHighlight } = {},
): Edit<string> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const kind = step ? layerKindOf(step.toolId) : null;
  if (!step || !kind || !getLayerSpec(kind)?.outline) return null;
  const fill =
    typeof step.values.fill === 'string' && step.values.fill.startsWith('#')
      ? step.values.fill
      : '#808080';
  const mesh = highlightedMesh(
    lines(columns, 4),
    lines(rows, 4),
    fill,
    highlight,
  );
  let made = '';
  const edit = chained(photo, [
    (now) => {
      const added = addBoard(
        { ...now, selection: { kind: 'step', stepId } },
        {
          name: 'Gradient mesh',
          contents: [
            {
              toolId: GRADIENT_MESH_TOOL,
              values: { mesh, placement: step.values.placement },
            },
          ],
          others: [],
        },
      );
      made = added?.result ?? '';
      return added;
    },
    (now) => clipTo(now, { ids: [made], by: stepId, hide: true }),
  ]);
  if (!edit || !made) return null;
  return { ...edit, label: 'Create gradient mesh', result: made };
}

/** The mesh of a gradient mesh step, or null when it is none. */
function meshOf(photo: PhotoDocument, stepId: string): ColorMesh | null {
  const step = photo.steps.find((each) => each.id === stepId);
  if (!step || step.toolId !== GRADIENT_MESH_TOOL) return null;
  return normalizeColorMesh(step.values.mesh);
}

const withMesh = (
  photo: PhotoDocument,
  stepId: string,
  mesh: ColorMesh,
  label: string,
  key?: string,
): Edit<true> | null => {
  const edit = editStepProps(photo, stepId, [['layer.mesh', mesh]]);
  return edit
    ? { ...edit, label, ...(key ? { key } : {}), result: true }
    : null;
};

/**
 * A mesh point (`index`, row by row) moved (0–1 of the box) or given a new
 * color or opacity. Changes of one point close together are one undo.
 */
export function changeMeshPoint(
  photo: PhotoDocument,
  stepId: string,
  index: number,
  change: { x?: number; y?: number; color?: string; opacity?: number },
): Edit<true> | null {
  const mesh = meshOf(photo, stepId);
  if (!mesh || index < 0 || index >= mesh.colors.length) return null;
  const points = [...mesh.points];
  if (change.x !== undefined) points[index * 2] = change.x;
  if (change.y !== undefined) points[index * 2 + 1] = change.y;
  const colors = [...mesh.colors];
  if (change.color) colors[index] = change.color;
  const opacity = mesh.opacity ? [...mesh.opacity] : colors.map(() => 100);
  if (change.opacity !== undefined) opacity[index] = change.opacity;
  const next = normalizeColorMesh({ ...mesh, points, colors, opacity });
  if (!next || JSON.stringify(next) === JSON.stringify(mesh)) return null;
  return withMesh(
    photo,
    stepId,
    next,
    'Change mesh point',
    `mesh-point:${stepId}:${index}`,
  );
}

/**
 * Lines added to a mesh through `column` and `row` (0–1 along it), as the
 * Mesh tool adds them where it clicks: colored as the mesh was there.
 */
export function addMeshLines(
  photo: PhotoDocument,
  stepId: string,
  at: { column?: number; row?: number },
): Edit<true> | null {
  const mesh = meshOf(photo, stepId);
  if (!mesh) return null;
  let next = mesh;
  if (at.column !== undefined) next = addMeshLine(next, 'column', at.column);
  if (at.row !== undefined) next = addMeshLine(next, 'row', at.row);
  if (next === mesh) return null;
  return withMesh(photo, stepId, next, 'Add mesh lines');
}
