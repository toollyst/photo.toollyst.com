import { rgbOfHex } from '../color/color-space';

/*
 * Illustrator's gradient mesh: a grid of points over a box, each with a
 * color, the colors flowing smoothly between them. The points and colors
 * make one smooth surface (Catmull-Rom both ways, as a warp mesh bends,
 * so a point moved bends the lines through it and the color with it);
 * colors mix premultiplied, so a see-through point fades without going
 * dark. Drawn by cutting the surface into small triangles whose colors
 * go straight from corner to corner, small enough not to show.
 * Positions are 0–1 of the box. Pure.
 */

export type ColorMesh = {
  /** Points across and down (2 or more each). */
  columns: number;
  rows: number;
  /** x, y of each point, row by row, 0–1 of the box (may go past it). */
  points: number[];
  /** Each point's color, `#rrggbb`. */
  colors: string[];
  /** Each point's opacity, 0–100; left out, all opaque. */
  opacity?: number[];
  /** The global swatch each point's color follows, null for none; left out, none does. */
  swatches?: (string | null)[];
};

/**
 * Fewest points across or down. There is no most (Illustrator's Create
 * Gradient Mesh has none): what it draws is cut into at most
 * `MAX_VERTICES` (fewer cuts a cell, never fewer cells).
 */
export const MIN_MESH_LINES = 2;

const HEX = /^#[0-9a-f]{6}$/i;
const round5 = (n: number) => Math.round(n * 1e5) / 1e5;
const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

/** An even mesh of one color: `columns` × `rows` points. */
export function flatColorMesh(
  columns: number,
  rows: number,
  color: string,
): ColorMesh {
  const points: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      points.push(i / (columns - 1), j / (rows - 1));
    }
  }
  return {
    columns,
    rows,
    points,
    colors: Array.from({ length: columns * rows }, () => color),
  };
}

/** A stored or given mesh, made valid; null when it can't be. */
export function normalizeColorMesh(value: unknown): ColorMesh | null {
  if (typeof value !== 'object' || value === null) return null;
  const { columns, rows, points, colors, opacity, swatches } = value as Record<
    string,
    unknown
  >;
  if (!Number.isInteger(columns) || !Number.isInteger(rows)) return null;
  const c = columns as number;
  const r = rows as number;
  const count = c * r;
  if (
    c < MIN_MESH_LINES ||
    r < MIN_MESH_LINES ||
    !Array.isArray(points) ||
    points.length !== count * 2 ||
    !points.every((n) => typeof n === 'number' && Number.isFinite(n)) ||
    !Array.isArray(colors) ||
    colors.length !== count ||
    !colors.every((color) => typeof color === 'string' && HEX.test(color))
  ) {
    return null;
  }
  const mesh: ColorMesh = {
    columns: c,
    rows: r,
    points: points.map((n: number) => round5(clamp(n, -4, 5))),
    colors: colors.map((color: string) => color.toLowerCase()),
  };
  if (
    Array.isArray(opacity) &&
    opacity.length === count &&
    opacity.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    opacity.some((n: number) => n < 100)
  ) {
    mesh.opacity = opacity.map((n: number) => Math.round(clamp(n, 0, 100)));
  }
  if (Array.isArray(swatches) && swatches.length === count) {
    const kept = swatches.map((id) => (typeof id === 'string' && id) || null);
    if (kept.some(Boolean)) mesh.swatches = kept;
  }
  return mesh;
}

/** Catmull-Rom through p1 and p2 at u (0–1), p0 and p3 on either side. */
const catmull = (p0: number, p1: number, p2: number, p3: number, u: number) =>
  0.5 *
  (2 * p1 +
    (p2 - p0) * u +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
    (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);

/** The values a mesh point carries: x, y, then premultiplied red, green, blue (0–1) and alpha. */
const CHANNELS = 6;

function valuesOf(mesh: ColorMesh): Float64Array {
  const count = mesh.columns * mesh.rows;
  const values = new Float64Array(count * CHANNELS);
  for (let p = 0; p < count; p++) {
    const [r, g, b] = rgbOfHex(mesh.colors[p]);
    const a = (mesh.opacity?.[p] ?? 100) / 100;
    values.set(
      [
        mesh.points[p * 2],
        mesh.points[p * 2 + 1],
        (r / 255) * a,
        (g / 255) * a,
        (b / 255) * a,
        a,
      ],
      p * CHANNELS,
    );
  }
  return values;
}

/** A mesh point's value `k` at column `i`, row `j`; past an edge, the line through the last two goes on. */
function valueAt(
  values: Float64Array,
  columns: number,
  rows: number,
  i: number,
  j: number,
  k: number,
): number {
  if (i < 0) {
    return (
      2 * valueAt(values, columns, rows, 0, j, k) -
      valueAt(values, columns, rows, 1, j, k)
    );
  }
  if (i >= columns) {
    return (
      2 * valueAt(values, columns, rows, columns - 1, j, k) -
      valueAt(values, columns, rows, columns - 2, j, k)
    );
  }
  if (j < 0) {
    return (
      2 * valueAt(values, columns, rows, i, 0, k) -
      valueAt(values, columns, rows, i, 1, k)
    );
  }
  if (j >= rows) {
    return (
      2 * valueAt(values, columns, rows, i, rows - 1, k) -
      valueAt(values, columns, rows, i, rows - 2, k)
    );
  }
  return values[(j * columns + i) * CHANNELS + k];
}

/** Where `s` (0–1) falls between `count` lines: the line before (never the last) and how far on. */
function spanOf(s: number, count: number): [number, number] {
  const f = clamp(s, 0, 1) * (count - 1);
  const i = Math.min(Math.floor(f), count - 2);
  return [i, f - i];
}

/** Colors stay colors: no overshoot past black, white or clear. */
function keepColors(out: Float64Array) {
  const a = clamp(out[5], 0, 1);
  out[5] = a;
  for (let k = 2; k < 5; k++) out[k] = clamp(out[k], 0, a);
}

/** The surface at s, t (0–1 along the columns and rows): `CHANNELS` values into `out`. */
function surfaceAt(
  values: Float64Array,
  columns: number,
  rows: number,
  s: number,
  t: number,
  out: Float64Array,
) {
  const at = (i: number, j: number, k: number) =>
    valueAt(values, columns, rows, i, j, k);
  const [i, u] = spanOf(s, columns);
  const [j, v] = spanOf(t, rows);
  for (let k = 0; k < CHANNELS; k++) {
    const row = (jj: number) =>
      catmull(
        at(i - 1, jj, k),
        at(i, jj, k),
        at(i + 1, jj, k),
        at(i + 2, jj, k),
        u,
      );
    out[k] = catmull(row(j - 1), row(j), row(j + 1), row(j + 2), v);
  }
  keepColors(out);
}

/** The mesh at s, t: where (0–1 of the box) and its color (straight `#rrggbb`) and opacity (0–100). */
export function colorMeshAt(
  mesh: ColorMesh,
  s: number,
  t: number,
): { x: number; y: number; color: string; opacity: number } {
  const out = new Float64Array(CHANNELS);
  surfaceAt(valuesOf(mesh), mesh.columns, mesh.rows, s, t, out);
  const a = out[5];
  const hex = (k: number) =>
    Math.round(a > 0 ? (out[k] / a) * 255 : 0)
      .toString(16)
      .padStart(2, '0');
  return {
    x: round5(out[0]),
    y: round5(out[1]),
    color: `#${hex(2)}${hex(3)}${hex(4)}`,
    opacity: Math.round(a * 100),
  };
}

/** Samples to a cell, each way, where a place on a mesh is looked for. */
const LOOK = 6;
/** Rounds of looking nearer to the best of them. */
const NEARER = 12;

/**
 * Where on the mesh (s, t: 0–1 along its columns and rows) the place `at`
 * (0–1 of the box) is, and how far off the nearest of it is when it isn't
 * on it: what a press on the mesh is on.
 */
export function meshPlaceAt(
  mesh: ColorMesh,
  at: { x: number; y: number },
): { s: number; t: number; away: number } {
  const values = valuesOf(mesh);
  const out = new Float64Array(CHANNELS);
  const awayAt = (s: number, t: number) => {
    surfaceAt(values, mesh.columns, mesh.rows, s, t, out);
    return Math.hypot(out[0] - at.x, out[1] - at.y);
  };
  let best = { s: 0, t: 0, away: Infinity };
  const look = (s: number, t: number) => {
    const [u, v] = [clamp(s, 0, 1), clamp(t, 0, 1)];
    const away = awayAt(u, v);
    if (away < best.away) best = { s: u, t: v, away };
  };
  const across = (mesh.columns - 1) * LOOK;
  const down = (mesh.rows - 1) * LOOK;
  for (let j = 0; j <= down; j++) {
    for (let i = 0; i <= across; i++) look(i / across, j / down);
  }
  let [ds, dt] = [1 / across, 1 / down];
  for (let round = 0; round < NEARER; round++) {
    const { s, t } = best;
    for (const [i, j] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
    ]) {
      look(s + i * ds, t + j * dt);
    }
    ds /= 2;
    dt /= 2;
  }
  return best;
}

/** The mesh's lines, each through its points as it is drawn: columns down, then rows across (0–1 of the box). */
export function meshLines(
  mesh: ColorMesh,
  steps = 8,
): { x: number; y: number }[][] {
  const values = valuesOf(mesh);
  const out = new Float64Array(CHANNELS);
  const at = (s: number, t: number) => {
    surfaceAt(values, mesh.columns, mesh.rows, s, t, out);
    return { x: out[0], y: out[1] };
  };
  const run = (count: number, place: (k: number) => { x: number; y: number }) =>
    Array.from({ length: count + 1 }, (_, k) => place(k / count));
  return [
    ...linesAlong(mesh.columns).map((s) =>
      run((mesh.rows - 1) * steps, (t) => at(s, t)),
    ),
    ...linesAlong(mesh.rows).map((t) =>
      run((mesh.columns - 1) * steps, (s) => at(s, t)),
    ),
  ];
}

/** Where the lines of a mesh are along one way, as 0–1 of it. */
const linesAlong = (count: number) =>
  Array.from({ length: count }, (_, k) => k / (count - 1));

/**
 * The mesh with a new line through `at` (0–1 along columns for `column`,
 * along rows for `row`), its points and colors where the surface has them,
 * so what it draws hardly changes (Illustrator's Mesh tool click). The same
 * mesh when a line is there already.
 */
export function addMeshLine(
  mesh: ColorMesh,
  way: 'column' | 'row',
  at: number,
): ColorMesh {
  const across = way === 'column' ? mesh.columns : mesh.rows;
  const lines = linesAlong(across);
  const place = clamp(at, 0, 1);
  if (lines.some((line) => Math.abs(line - place) < 1e-3)) return mesh;
  const index = lines.findIndex((line) => line > place);
  const columns = mesh.columns + (way === 'column' ? 1 : 0);
  const rows = mesh.rows + (way === 'row' ? 1 : 0);
  const points: number[] = [];
  const colors: string[] = [];
  const opacity: number[] = [];
  const swatches: (string | null)[] = [];
  const keep = (i: number, j: number) => {
    const p = j * mesh.columns + i;
    points.push(mesh.points[p * 2], mesh.points[p * 2 + 1]);
    colors.push(mesh.colors[p]);
    opacity.push(mesh.opacity?.[p] ?? 100);
    swatches.push(mesh.swatches?.[p] ?? null);
  };
  const made = (s: number, t: number) => {
    const point = colorMeshAt(mesh, s, t);
    points.push(point.x, point.y);
    colors.push(point.color);
    opacity.push(point.opacity);
    swatches.push(null);
  };
  const oldColumns = linesAlong(mesh.columns);
  const oldRows = linesAlong(mesh.rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      if (way === 'column') {
        if (i === index) made(place, oldRows[j]);
        else keep(i < index ? i : i - 1, j);
      } else if (j === index) {
        made(oldColumns[i], place);
      } else {
        keep(i, j < index ? j : j - 1);
      }
    }
  }
  return (
    normalizeColorMesh({ columns, rows, points, colors, opacity, swatches }) ??
    mesh
  );
}

/** Small triangles of the mesh in pixels of a `width` × `height` box: corners and premultiplied colors. */
export type MeshTriangles = {
  /** x, y per vertex, pixels. */
  positions: Float32Array;
  /** Premultiplied r, g, b, a per vertex, 0–1. */
  colors: Float32Array;
  /** Three vertex indices per triangle. */
  indices: Uint32Array;
  /** Vertices along the mesh's edge, in order round it: what clips it. */
  outline: number[];
};

/** The most vertices a mesh is cut into, however big it draws. */
const MAX_VERTICES = 400_000;

/**
 * The mesh cut into triangles small enough (`pixels` across, about) that
 * colors going straight between their corners look like the surface.
 */
export function meshTriangles(
  mesh: ColorMesh,
  width: number,
  height: number,
  pixels = 4,
): MeshTriangles {
  const values = valuesOf(mesh);
  const { columns, rows } = mesh;
  // How finely to cut: by the longest a line of the mesh runs on screen.
  let longest = 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const p = (j * columns + i) * CHANNELS;
      for (const [di, dj] of [
        [1, 0],
        [0, 1],
      ]) {
        if (i + di >= columns || j + dj >= rows) continue;
        const q = ((j + dj) * columns + i + di) * CHANNELS;
        longest = Math.max(
          longest,
          Math.hypot(
            (values[q] - values[p]) * width,
            (values[q + 1] - values[p + 1]) * height,
          ),
        );
      }
    }
  }
  let steps = Math.max(1, Math.ceil(longest / pixels));
  const cellsAcross = columns - 1;
  const cellsDown = rows - 1;
  while (
    (cellsAcross * steps + 1) * (cellsDown * steps + 1) > MAX_VERTICES &&
    steps > 1
  ) {
    steps--;
  }
  const across = cellsAcross * steps + 1;
  const down = cellsDown * steps + 1;
  const positions = new Float32Array(across * down * 2);
  const colors = new Float32Array(across * down * 4);
  // The surface at each vertex, as `surfaceAt` works it out (the same
  // sums): Catmull-Rom along each row of points, then down. The part
  // along the rows depends only on the vertex's column, so it is worked
  // out once a column, for every row of points and the one past each end.
  const padded = rows + 2;
  const along = new Float64Array(across * padded * CHANNELS);
  for (let x = 0; x < across; x++) {
    const [i, u] = spanOf(x / (across - 1), columns);
    for (let jj = -1; jj <= rows; jj++) {
      const at = (x * padded + jj + 1) * CHANNELS;
      for (let k = 0; k < CHANNELS; k++) {
        along[at + k] = catmull(
          valueAt(values, columns, rows, i - 1, jj, k),
          valueAt(values, columns, rows, i, jj, k),
          valueAt(values, columns, rows, i + 1, jj, k),
          valueAt(values, columns, rows, i + 2, jj, k),
          u,
        );
      }
    }
  }
  const out = new Float64Array(CHANNELS);
  for (let y = 0; y < down; y++) {
    const [j, v] = spanOf(y / (down - 1), rows);
    for (let x = 0; x < across; x++) {
      // Rows j − 1 to j + 2, from the one past the top.
      const at = (x * padded + j) * CHANNELS;
      for (let k = 0; k < CHANNELS; k++) {
        out[k] = catmull(
          along[at + k],
          along[at + CHANNELS + k],
          along[at + 2 * CHANNELS + k],
          along[at + 3 * CHANNELS + k],
          v,
        );
      }
      keepColors(out);
      const p = y * across + x;
      positions[p * 2] = out[0] * width;
      positions[p * 2 + 1] = out[1] * height;
      colors[p * 4] = out[2];
      colors[p * 4 + 1] = out[3];
      colors[p * 4 + 2] = out[4];
      colors[p * 4 + 3] = out[5];
    }
  }
  const indices = new Uint32Array((across - 1) * (down - 1) * 6);
  let n = 0;
  for (let y = 0; y < down - 1; y++) {
    for (let x = 0; x < across - 1; x++) {
      const a = y * across + x;
      const b = a + 1;
      const c = a + across;
      const d = c + 1;
      indices[n] = a;
      indices[n + 1] = b;
      indices[n + 2] = d;
      indices[n + 3] = a;
      indices[n + 4] = d;
      indices[n + 5] = c;
      n += 6;
    }
  }
  const outline: number[] = [];
  for (let x = 0; x < across; x++) outline.push(x);
  for (let y = 1; y < down; y++) outline.push(y * across + across - 1);
  for (let x = across - 2; x >= 0; x--) outline.push((down - 1) * across + x);
  for (let y = down - 2; y > 0; y--) outline.push(y * across);
  return { positions, colors, indices, outline };
}

/**
 * The triangles filled into straight RGBA bytes `width` × `height`: each
 * pixel whose middle a triangle covers takes its color there (later
 * triangles over earlier where the mesh folds). The edge is left hard: the
 * caller clips it smooth by `outline`.
 */
export function fillMeshTriangles(
  triangles: MeshTriangles,
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  return fillMeshInto(
    triangles,
    width,
    height,
    new Uint8ClampedArray(width * height * 4),
    255,
  );
}

/**
 * The same, in straight RGBA floats 0–1, unrounded: what the GPU engine
 * fills its mesh with.
 */
export function fillMeshFloats(
  triangles: MeshTriangles,
  width: number,
  height: number,
): Float32Array<ArrayBuffer> {
  return fillMeshInto(
    triangles,
    width,
    height,
    new Float32Array(width * height * 4),
    1,
  );
}

/**
 * The pixels the triangle whose corners start at `t` in `indices` may
 * fill (its corners' bounds, whole pixels, cut to the box), into `box`:
 * first and last column, first and last row. False when it fills none
 * (no area, or off the box).
 */
function triangleBox(
  { positions, indices }: MeshTriangles,
  t: number,
  width: number,
  height: number,
  box: Int32Array,
): boolean {
  const a = indices[t];
  const b = indices[t + 1];
  const c = indices[t + 2];
  const ax = positions[a * 2];
  const ay = positions[a * 2 + 1];
  const bx = positions[b * 2];
  const by = positions[b * 2 + 1];
  const cx = positions[c * 2];
  const cy = positions[c * 2 + 1];
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 1e-9) return false;
  box[0] = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  box[1] = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
  box[2] = Math.max(0, Math.floor(Math.min(ay, by, cy)));
  box[3] = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
  return box[0] <= box[1] && box[2] <= box[3];
}

/** A mesh's triangles sorted into square tiles of its box (`meshBins`). */
export type MeshBins = {
  /** Tiles across and down the box. */
  columns: number;
  rows: number;
  /** Where each tile's triangles start in `list`, row by row; one more for the end. */
  starts: Uint32Array;
  /** The triangles (their number: corners from 3 × it in `indices`) of each tile in turn, in the mesh's order. */
  list: Uint32Array;
};

/**
 * Which triangles may fill each `tile` × `tile` tile of a `width` ×
 * `height` box: those whose pixels (`triangleBox`, as `fillMeshTriangles`
 * fills them) meet it, in order, so a GPU pass that fills the mesh
 * (`render/gpu/paint/mesh-fill.ts`) reads only its tile's list and lets the
 * last that covers a pixel win, as the later triangles are filled over
 * the earlier.
 */
export function meshBins(
  triangles: MeshTriangles,
  width: number,
  height: number,
  tile: number,
): MeshBins {
  const columns = Math.max(1, Math.ceil(width / tile));
  const rows = Math.max(1, Math.ceil(height / tile));
  const count = triangles.indices.length / 3;
  // Each triangle's tiles: first and last column, first and last row.
  const spans = new Int32Array(count * 4);
  const counts = new Uint32Array(columns * rows);
  const box = new Int32Array(4);
  for (let n = 0; n < count; n++) {
    const at = n * 4;
    if (!triangleBox(triangles, n * 3, width, height, box)) {
      spans[at] = -1;
      continue;
    }
    for (let k = 0; k < 4; k++) spans[at + k] = Math.floor(box[k] / tile);
    for (let row = spans[at + 2]; row <= spans[at + 3]; row++) {
      for (let column = spans[at]; column <= spans[at + 1]; column++) {
        counts[row * columns + column]++;
      }
    }
  }
  const starts = new Uint32Array(columns * rows + 1);
  for (let t = 0; t < counts.length; t++) starts[t + 1] = starts[t] + counts[t];
  const list = new Uint32Array(starts[counts.length]);
  const filled = starts.slice(0, counts.length);
  for (let n = 0; n < count; n++) {
    if (spans[n * 4] < 0) continue;
    for (let row = spans[n * 4 + 2]; row <= spans[n * 4 + 3]; row++) {
      for (let column = spans[n * 4]; column <= spans[n * 4 + 1]; column++) {
        list[filled[row * columns + column]++] = n;
      }
    }
  }
  return { columns, rows, starts, list };
}

/** The triangles filled into `out`, each value `unit` at full (255 for bytes, 1 for floats). */
function fillMeshInto<T extends Uint8ClampedArray | Float32Array>(
  triangles: MeshTriangles,
  width: number,
  height: number,
  out: T,
  unit: number,
): T {
  const { positions, colors, indices } = triangles;
  const covered = new Uint8Array(width * height);
  const box = new Int32Array(4);
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]];
    const ax = positions[a * 2];
    const ay = positions[a * 2 + 1];
    const bx = positions[b * 2];
    const by = positions[b * 2 + 1];
    const cx = positions[c * 2];
    const cy = positions[c * 2 + 1];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!triangleBox(triangles, t, width, height, box)) continue;
    const [x0, x1, y0, y1] = box;
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        // Barycentric weights; a pixel on a shared edge goes to the first.
        const wa = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const wb = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const wc = 1 - wa - wb;
        if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
        const p = y * width + x;
        const alpha =
          colors[a * 4 + 3] * wa +
          colors[b * 4 + 3] * wb +
          colors[c * 4 + 3] * wc;
        const at = p * 4;
        for (let k = 0; k < 3; k++) {
          const premultiplied =
            colors[a * 4 + k] * wa +
            colors[b * 4 + k] * wb +
            colors[c * 4 + k] * wc;
          out[at + k] = alpha > 0 ? (premultiplied / alpha) * unit : 0;
        }
        out[at + 3] = alpha * unit;
        covered[p] = 1;
      }
    }
  }
  // A pixel's worth past the edge takes its neighbor's color, so the
  // smooth clip has color to show there.
  const edge: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (covered[p]) continue;
      for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
        [1, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const q = ny * width + nx;
        if (covered[q]) {
          edge.push(p, q);
          break;
        }
      }
    }
  }
  for (let k = 0; k < edge.length; k += 2) {
    out.copyWithin(edge[k] * 4, edge[k + 1] * 4, edge[k + 1] * 4 + 4);
  }
  return out;
}
