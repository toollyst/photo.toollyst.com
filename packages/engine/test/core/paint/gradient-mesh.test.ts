import { describe, expect, it } from 'vitest';

import {
  addMeshLine,
  colorMeshAt,
  fillMeshFloats,
  fillMeshTriangles,
  flatColorMesh,
  meshLines,
  meshPlaceAt,
  meshTriangles,
  normalizeColorMesh,
} from '../../../src/core/paint/gradient-mesh';

/** Two columns: red on the left, blue on the right. */
const redToBlue = () => {
  const mesh = flatColorMesh(2, 2, '#ff0000');
  mesh.colors = ['#ff0000', '#0000ff', '#ff0000', '#0000ff'];
  return mesh;
};

const pixel = (data: Uint8ClampedArray, width: number, x: number, y: number) =>
  Array.from(data.slice((y * width + x) * 4, (y * width + x) * 4 + 4));

describe('a gradient mesh', () => {
  it('is made valid, or turned away', () => {
    const mesh = redToBlue();
    expect(normalizeColorMesh(mesh)).toEqual(mesh);
    expect(normalizeColorMesh({ ...mesh, colors: ['red'] })).toBeNull();
    expect(normalizeColorMesh({ ...mesh, columns: 1 })).toBeNull();
    // All opaque is not kept.
    expect(
      normalizeColorMesh({ ...mesh, opacity: [100, 100, 100, 100] }),
    ).toEqual(mesh);
    expect(
      normalizeColorMesh({ ...mesh, opacity: [100, 50, 100, 100] })?.opacity,
    ).toEqual([100, 50, 100, 100]);
  });

  it('has each point’s color at the point, and flows between', () => {
    const mesh = redToBlue();
    expect(colorMeshAt(mesh, 0, 0).color).toBe('#ff0000');
    expect(colorMeshAt(mesh, 1, 1).color).toBe('#0000ff');
    const middle = colorMeshAt(mesh, 0.5, 0.5);
    expect(middle).toMatchObject({ x: 0.5, y: 0.5, color: '#800080' });
  });

  it('fills its box, the colors flowing across it', () => {
    const data = fillMeshTriangles(meshTriangles(redToBlue(), 40, 20), 40, 20);
    expect(pixel(data, 40, 0, 10)[0]).toBeGreaterThan(240);
    expect(pixel(data, 40, 39, 10)[2]).toBeGreaterThan(240);
    const [r, , b, a] = pixel(data, 40, 20, 10);
    expect(Math.abs(r - b)).toBeLessThan(16);
    expect(a).toBe(255);
  });

  it('bends with a moved point, and fades see-through without going dark', () => {
    const mesh = flatColorMesh(3, 3, '#ffffff');
    mesh.points[8] = 0.9; // the middle point, far right
    mesh.colors[4] = '#000000';
    const data = fillMeshTriangles(meshTriangles(mesh, 50, 50), 50, 50);
    // The dark middle went right with its point.
    expect(pixel(data, 50, 44, 25)[0]).toBeLessThan(pixel(data, 50, 12, 25)[0]);
    const clear = flatColorMesh(2, 2, '#ff0000');
    clear.opacity = [100, 0, 100, 0];
    const faded = fillMeshTriangles(meshTriangles(clear, 40, 10), 40, 10);
    const [r, g, , a] = pixel(faded, 40, 20, 5);
    expect(r).toBe(255);
    expect(g).toBe(0);
    expect(a).toBeGreaterThan(100);
    expect(a).toBeLessThan(155);
  });

  it('fills the same in floats, unrounded (the GPU engine)', () => {
    const mesh = flatColorMesh(3, 3, '#ffffff');
    mesh.points[8] = 0.9;
    mesh.colors[4] = '#203040';
    mesh.opacity = [100, 60, 100, 100, 30, 100, 100, 100, 0];
    const triangles = meshTriangles(mesh, 37, 23);
    const bytes = fillMeshTriangles(triangles, 37, 23);
    const floats = fillMeshFloats(triangles, 37, 23);
    // The bytes are the floats rounded, and only rounded.
    let between = 0;
    for (let i = 0; i < bytes.length; i++) {
      expect(Math.abs(floats[i] * 255 - bytes[i])).toBeLessThanOrEqual(0.5);
      if (Math.abs(floats[i] * 255 - Math.round(floats[i] * 255)) > 0.01) {
        between++;
      }
    }
    // Most of a smooth mesh lies between levels: the floats keep it.
    expect(between).toBeGreaterThan(bytes.length / 4);
  });

  it('takes a new line where the surface is, keeping its corners', () => {
    const mesh = redToBlue();
    const more = addMeshLine(mesh, 'column', 0.5);
    expect(more.columns).toBe(3);
    expect(more.colors).toEqual([
      '#ff0000',
      '#800080',
      '#0000ff',
      '#ff0000',
      '#800080',
      '#0000ff',
    ]);
    expect(addMeshLine(more, 'column', 0.5)).toBe(more);
    expect(addMeshLine(more, 'row', 0.25).rows).toBe(3);
  });

  it('finds the place of it that is pressed, however it is bent', () => {
    const mesh = flatColorMesh(3, 4, '#336699');
    // Its middle column pulled to the right.
    mesh.points[4 * 2] = 0.7;
    const place = colorMeshAt(mesh, 0.4, 0.55);
    const found = meshPlaceAt(mesh, place);
    expect(found.s).toBeCloseTo(0.4, 2);
    expect(found.t).toBeCloseTo(0.55, 2);
    expect(found.away).toBeLessThan(1e-3);
    // Off it, the nearest of its edge.
    expect(meshPlaceAt(mesh, { x: -0.5, y: 0 })).toMatchObject({ s: 0, t: 0 });
    expect(meshPlaceAt(mesh, { x: -0.5, y: 0 }).away).toBeCloseTo(0.5);
  });

  it('has a line down each column and across each row, through its points', () => {
    const mesh = flatColorMesh(3, 2, '#336699');
    const lines = meshLines(mesh, 4);
    expect(lines).toHaveLength(5);
    expect(lines[1][0]).toEqual({ x: 0.5, y: 0 });
    expect(lines[1].at(-1)).toEqual({ x: 0.5, y: 1 });
    expect(lines[4]).toHaveLength(9);
  });
});
