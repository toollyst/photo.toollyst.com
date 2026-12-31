import { describe, expect, it } from 'vitest';

import {
  addMeshLines,
  changeMeshPoint,
  clippedBy,
  createGradientMesh,
  GRADIENT_MESH_TOOL,
  isStepOn,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

describe('Create Gradient Mesh', () => {
  const star = layered(EMPTY, 'layer:shape', {
    values: { shape: 'star', fill: '#336699' },
  });

  it('puts a mesh of the fill above the shape, clipped by it, the shape hidden', () => {
    const edit = createGradientMesh(star.photo, star.id, {
      columns: 3,
      rows: 3,
      highlight: { to: 'center', amount: 100 },
    });
    const made = after(star.photo, edit);
    const mesh = made.steps.find((step) => step.id === edit?.result);
    expect(mesh?.toolId).toBe(GRADIENT_MESH_TOOL);
    const values = mesh?.values.mesh as { colors: string[] };
    expect(values.colors[0]).toBe('#336699');
    expect(values.colors[4]).toBe('#ffffff');
    const shape = made.steps.find((step) => step.id === star.id);
    expect(mesh?.values.placement).toEqual(shape?.values.placement);
    // Clipped by the shape (on the mesh's own layer), the shape hidden.
    const clipped = made.steps.find(
      (step) => step.groupId === mesh?.groupId && clippedBy(made, step.id),
    );
    expect(clipped && clippedBy(made, clipped.id)).toBe(star.id);
    expect(shape && isStepOn(made, shape)).toBe(false);
    expect(
      made.steps.findIndex((step) => step.id === mesh?.id),
    ).toBeGreaterThan(made.steps.findIndex((step) => step.id === star.id));
    expect(createGradientMesh(made, mesh?.id as string)).toBeNull();
  });

  it('moves and recolors a point, and adds lines', () => {
    const edit = createGradientMesh(star.photo, star.id, {
      columns: 2,
      rows: 2,
    });
    const made = after(star.photo, edit);
    const id = edit?.result as string;
    const moved = changeMeshPoint(made, id, 3, { x: 0.8, color: '#ff0000' });
    expect(moved?.key).toBe(`mesh-point:${id}:3`);
    const recolored = after(made, moved);
    const mesh = recolored.steps.find((step) => step.id === id)?.values
      .mesh as { points: number[]; colors: string[] };
    expect(mesh.points[6]).toBe(0.8);
    expect(mesh.colors[3]).toBe('#ff0000');
    const lined = after(
      recolored,
      addMeshLines(recolored, id, { column: 0.5, row: 0.5 }),
    );
    const more = lined.steps.find((step) => step.id === id)?.values.mesh as {
      columns: number;
      rows: number;
    };
    expect([more.columns, more.rows]).toEqual([3, 3]);
    expect(changeMeshPoint(made, id, 99, { x: 0 })).toBeNull();
  });
});
