import type { SolidMesh } from './mesh';

/*
 * A 3D object drawn: turned, seen in perspective, and lit pixel by pixel
 * (each pixel by the way the surface faces there), the nearest surface
 * showing (a depth a pixel). Where it has an edge, against what is behind
 * it or within itself, the pixel is looked at in 32 places, so edges are as
 * smooth as an outline the canvas fills. Drawn a band of rows at a time, so
 * a picture of any size takes no more room than one band. Pure.
 */

export type SolidView = {
  /** Turns about X, Y and Z, in degrees, in that order. */
  rotateX: number;
  rotateY: number;
  rotateZ: number;
  /** The eye's distance, in the mesh's units; 0 is no perspective. */
  eye: number;
  /** Where the picture puts what is seen: x' = a·x + c·y + e, y' = b·x + d·y + f. */
  place: { a: number; b: number; c: number; d: number; e: number; f: number };
};

export type SolidLight = {
  /** Toward the light, unit. */
  toward: readonly [number, number, number];
  intensity: number;
  ambient: number;
  highlight: number;
};

/** Artwork laid on the surface: levels, each half the one before, premultiplied RGBA. */
export type SolidArt = {
  levels: { width: number; height: number; data: Uint8ClampedArray }[];
  /** Where on the surface it lies. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** How far round the surface comes back to itself; 0 it doesn't. */
  round: number;
};

export type SolidPaint = {
  /** The color it has, and the one its shade goes to, 0–255. */
  color: readonly number[];
  shade: readonly number[];
  light: SolidLight;
  /** What is laid on its front, and on its side (`SolidMesh.surfaces`). */
  art: readonly (SolidArt | null)[];
};

/** Places in a pixel an edge is looked at. */
const PLACES = 32;
const PLACE_X = new Float64Array(PLACES);
const PLACE_Y = new Float64Array(PLACES);
for (let k = 0; k < PLACES; k++) {
  // Hammersley's set: each its own row and column of the pixel.
  let bits = k;
  let turned = 0;
  for (let b = 0; b < 5; b++) {
    turned = turned * 2 + (bits & 1);
    bits >>= 1;
  }
  PLACE_X[k] = (turned + 0.5) / PLACES;
  PLACE_Y[k] = (k + 0.5) / PLACES;
}

/** The most pixels a band holds. */
const BAND = 1 << 20;

const RAD = Math.PI / 180;

/** Rotation by X, then Y, then Z (degrees), as the nine numbers of a matrix. */
export function rotationOf(x: number, y: number, z: number) {
  const [cx, sx] = [Math.cos(x * RAD), Math.sin(x * RAD)];
  const [cy, sy] = [Math.cos(y * RAD), Math.sin(y * RAD)];
  const [cz, sz] = [Math.cos(z * RAD), Math.sin(z * RAD)];
  return [
    cy * cz,
    sx * sy * cz - cx * sz,
    cx * sy * cz + sx * sz,
    cy * sz,
    sx * sy * sz + cx * cz,
    cx * sy * sz - sx * cz,
    -sy,
    sx * cy,
    cx * cy,
  ];
}

type Seen = {
  /** Where each corner lands, and how near it is (bigger is nearer). */
  x: Float64Array;
  y: Float64Array;
  near: Float64Array;
  /** What a corner's own values count by in perspective. */
  weight: Float64Array;
};

type SeenFlat = {
  loops: { x: Float64Array; y: Float64Array }[];
  frame: Seen;
  /** The way its seen side faces. */
  normal: [number, number, number];
  mapped: number;
  surface: number[];
  top: number;
  bottom: number;
};

/** A picture's part: what is drawn there, RGBA, not premultiplied. */
export type SolidPart = {
  x: number;
  y: number;
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

/** The box, in whole pixels of a picture `width` × `height`, the object covers; null when none. */
export type SolidBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** An object made ready to draw one way: `box` it covers, `draw` a part of it. */
export function seenSolid(mesh: SolidMesh, view: SolidView) {
  const m = rotationOf(view.rotateX, view.rotateY, view.rotateZ);
  const { a, b, c, d, e, f } = view.place;
  const { eye } = view;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const see = (points: Float32Array): Seen => {
    const n = points.length / 3;
    const seen: Seen = {
      x: new Float64Array(n),
      y: new Float64Array(n),
      near: new Float64Array(n),
      weight: new Float64Array(n),
    };
    for (let i = 0, p = 0; i < n; i++, p += 3) {
      const [px, py, pz] = [points[p], points[p + 1], points[p + 2]];
      const x = m[0] * px + m[1] * py + m[2] * pz;
      const y = m[3] * px + m[4] * py + m[5] * pz;
      const z = m[6] * px + m[7] * py + m[8] * pz;
      const by = eye ? eye / Math.max(eye - z, eye * 1e-3) : 1;
      const [sx, sy] = [x * by, y * by];
      seen.x[i] = a * sx + c * sy + e;
      seen.y[i] = b * sx + d * sy + f;
      seen.weight[i] = by;
      seen.near[i] = eye ? by : z;
    }
    return seen;
  };
  const reach = (x: Float64Array, y: Float64Array) => {
    for (let i = 0; i < x.length; i++) {
      if (x[i] < left) left = x[i];
      if (x[i] > right) right = x[i];
      if (y[i] < top) top = y[i];
      if (y[i] > bottom) bottom = y[i];
    }
  };
  const corners = see(mesh.points);
  reach(corners.x, corners.y);
  const turn = (n: readonly number[]): [number, number, number] => [
    m[0] * n[0] + m[1] * n[1] + m[2] * n[2],
    m[3] * n[0] + m[4] * n[1] + m[5] * n[2],
    m[6] * n[0] + m[7] * n[1] + m[8] * n[2],
  ];
  const normals = new Float32Array(mesh.normals.length);
  for (let i = 0; i < normals.length; i += 3) {
    const [x, y, z] = [
      mesh.normals[i],
      mesh.normals[i + 1],
      mesh.normals[i + 2],
    ];
    normals[i] = m[0] * x + m[1] * y + m[2] * z;
    normals[i + 1] = m[3] * x + m[4] * y + m[5] * z;
    normals[i + 2] = m[6] * x + m[7] * y + m[8] * z;
  }
  const flats = mesh.flats.map((face): SeenFlat => {
    let [low, high] = [Infinity, -Infinity];
    const loops = face.loops.map((loop) => {
      const { x, y } = see(loop);
      reach(x, y);
      for (const value of y) {
        if (value < low) low = value;
        if (value > high) high = value;
      }
      return { x, y };
    });
    const normal = turn(face.normal);
    const [x, y, z] = turn(face.frame[0].at);
    // From it to the eye: the side seen is the one lit.
    const faces = eye
      ? normal[2] * (eye - z) - normal[0] * x - normal[1] * y
      : normal[2];
    return {
      loops,
      frame: see(Float32Array.from(face.frame.flatMap(({ at }) => at))),
      normal: faces < 0 ? [-normal[0], -normal[1], -normal[2]] : normal,
      mapped: face.mapped,
      surface: face.frame.flatMap(({ u, v }) => [u, v]),
      top: low,
      bottom: high,
    };
  });
  const edges = mesh.edges.map(see);
  // Which way each triangle is seen: 1 its outside, −1 its inside.
  const { triangles } = mesh;
  const count = triangles.length / 3;
  const sides = new Int8Array(count);
  const flip = a * d - b * c < 0 ? -1 : 1;
  for (let t = 0; t < count; t++) {
    const [i, j, k] = [
      triangles[t * 3],
      triangles[t * 3 + 1],
      triangles[t * 3 + 2],
    ];
    const area =
      ((corners.x[j] - corners.x[i]) * (corners.y[k] - corners.y[i]) -
        (corners.x[k] - corners.x[i]) * (corners.y[j] - corners.y[i])) *
      flip;
    // The triangle's own way (as it is wound), beside its corners' way.
    const p = mesh.points;
    const ux = p[j * 3] - p[i * 3];
    const uy = p[j * 3 + 1] - p[i * 3 + 1];
    const uz = p[j * 3 + 2] - p[i * 3 + 2];
    const vx = p[k * 3] - p[i * 3];
    const vy = p[k * 3 + 1] - p[i * 3 + 1];
    const vz = p[k * 3 + 2] - p[i * 3 + 2];
    const n = mesh.normals;
    const same =
      (uy * vz - uz * vy) * (n[i * 3] + n[j * 3] + n[k * 3]) +
      (uz * vx - ux * vz) * (n[i * 3 + 1] + n[j * 3 + 1] + n[k * 3 + 1]) +
      (ux * vy - uy * vx) * (n[i * 3 + 2] + n[j * 3 + 2] + n[k * 3 + 2]);
    sides[t] = area * same >= 0 ? 1 : -1;
  }
  const box: SolidBox | null =
    right > left && bottom > top
      ? {
          left: Math.floor(left),
          top: Math.floor(top),
          right: Math.ceil(right),
          bottom: Math.ceil(bottom),
        }
      : null;
  return { mesh, corners, normals, flats, edges, sides, box, eye };
}

export type SeenSolid = ReturnType<typeof seenSolid>;

/**
 * The object inside a picture `size`, a band of rows after another, each
 * handed to `put`; what lies outside the picture isn't drawn.
 */
export function drawSolid(
  seen: SeenSolid,
  size: { width: number; height: number },
  paint: SolidPaint,
  put: (part: SolidPart) => void,
) {
  const { box } = seen;
  if (!box) return;
  const left = Math.max(0, box.left);
  const right = Math.min(size.width, box.right);
  const top = Math.max(0, box.top);
  const bottom = Math.min(size.height, box.bottom);
  if (right <= left || bottom <= top) return;
  const width = right - left;
  const rows = Math.max(1, Math.floor(BAND / (width + 2)));
  for (let y = top; y < bottom; y += rows) {
    const height = Math.min(rows, bottom - y);
    put(drawBand(seen, paint, left, y, width, height));
  }
}

/** One band: a pixel around it is looked at too, to find its edges. */
function drawBand(
  seen: SeenSolid,
  paint: SolidPaint,
  left: number,
  top: number,
  width: number,
  height: number,
): SolidPart {
  const w = width + 2;
  const h = height + 2;
  const x0 = left - 1;
  const y0 = top - 1;
  const { mesh, corners, flats, eye } = seen;
  const { triangles, sheets } = mesh;
  const { x: sx, y: sy, near } = corners;
  const count = triangles.length / 3;
  const depth = new Float64Array(w * h).fill(-Infinity);
  /** What shows: a triangle's number + 1, a flat face's −(number + 1), 0 none. */
  const shows = new Int32Array(w * h);
  // The triangles that reach this band.
  const mine: number[] = [];
  for (let t = 0, q = 0; t < count; t++, q += 3) {
    const [i, j, k] = [triangles[q], triangles[q + 1], triangles[q + 2]];
    const low = Math.min(sy[i], sy[j], sy[k]);
    const high = Math.max(sy[i], sy[j], sy[k]);
    if (high < y0 || low > y0 + h) continue;
    if (Math.max(sx[i], sx[j], sx[k]) < x0) continue;
    if (Math.min(sx[i], sx[j], sx[k]) > x0 + w) continue;
    if (mesh.closed && seen.sides[t] < 0) continue;
    mine.push(t);
  }
  /** A flat face's nearness as a plane over the picture: at 0,0 and by a pixel. */
  const planes = flats.map(({ frame }) =>
    planeOf(frame.x, frame.y, frame.near),
  );
  // Each pixel's middle: what is nearest there.
  for (const t of mine) {
    const q = t * 3;
    const [i, j, k] = [triangles[q], triangles[q + 1], triangles[q + 2]];
    const area =
      (sx[j] - sx[i]) * (sy[k] - sy[i]) - (sx[k] - sx[i]) * (sy[j] - sy[i]);
    if (Math.abs(area) < 1e-12) continue;
    const by = 1 / area;
    const xMin = Math.max(
      0,
      Math.ceil(Math.min(sx[i], sx[j], sx[k]) - x0 - 0.5),
    );
    const xMax = Math.min(
      w - 1,
      Math.floor(Math.max(sx[i], sx[j], sx[k]) - x0 - 0.5),
    );
    const yMin = Math.max(
      0,
      Math.ceil(Math.min(sy[i], sy[j], sy[k]) - y0 - 0.5),
    );
    const yMax = Math.min(
      h - 1,
      Math.floor(Math.max(sy[i], sy[j], sy[k]) - y0 - 0.5),
    );
    // Shares of the second and third corner, and how they go by a pixel.
    const jx = (sy[k] - sy[i]) * by;
    const jy = -(sx[k] - sx[i]) * by;
    const kx = -(sy[j] - sy[i]) * by;
    const ky = (sx[j] - sx[i]) * by;
    const nj = near[j] - near[i];
    const nk = near[k] - near[i];
    for (let y = yMin; y <= yMax; y++) {
      const py = y + y0 + 0.5 - sy[i];
      let px = xMin + x0 + 0.5 - sx[i];
      const at = y * w;
      for (let x = xMin; x <= xMax; x++, px++) {
        const lj = px * jx + py * jy;
        const lk = px * kx + py * ky;
        if (lj < -HAIR || lk < -HAIR || lj + lk > 1 + HAIR) continue;
        const z = near[i] + lj * nj + lk * nk;
        if (z > depth[at + x]) {
          depth[at + x] = z;
          shows[at + x] = t + 1;
        }
      }
    }
  }
  flats.forEach((face, index) => {
    if (face.bottom < y0 || face.top > y0 + h) return;
    const plane = planes[index];
    if (!plane) return;
    const spans = spansOf(face, y0 + 0.5, 1, h);
    for (let y = 0; y < h; y++) {
      const cuts = spans[y];
      const at = y * w;
      for (let s = 0; s + 1 < cuts.length; s += 2) {
        const from = Math.max(0, Math.ceil(cuts[s] - x0 - 0.5));
        const to = Math.min(w - 1, Math.ceil(cuts[s + 1] - x0 - 0.5) - 1);
        let z =
          plane.at + plane.byX * (from + x0 + 0.5) + plane.byY * (y + y0 + 0.5);
        for (let x = from; x <= to; x++, z += plane.byX) {
          if (z > depth[at + x]) {
            depth[at + x] = z;
            shows[at + x] = -(index + 1);
          }
        }
      }
    }
  });

  // The pixels an edge passes: looked at in 32 places.
  const marks = new Uint8Array(w * h);
  markEdges(seen, marks, x0, y0, w, h);
  const sheetOf = (shown: number) =>
    shown > 0 ? sheets[shown - 1] : shown === 0 ? -1 : 1000 - shown;
  /** A pixel's worth of depth, in what `depth` counts by. */
  const pixel = (z: number) => (eye ? (z * z) / eye : 1);
  // Two pixels side by side, `by` apart: whether an edge is between them.
  const between = (at: number, by: number, inner: boolean) => {
    const here = sheetOf(shows[at]);
    if (here !== sheetOf(shows[at + by])) {
      marks[at] = 1;
      marks[at + by] = 1;
      return;
    }
    // One surface: folded over itself, or turning away.
    if (!inner || here !== sheetOf(shows[at - by])) return;
    const bend = Math.abs(depth[at - by] - 2 * depth[at] + depth[at + by]);
    if (bend > 1.5 * pixel(depth[at])) {
      marks[at - by] = 1;
      marks[at] = 1;
      marks[at + by] = 1;
    }
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0, at = y * w; x < w; x++, at++) {
      const here = shows[at];
      if (x + 1 < w && shows[at + 1] !== here) between(at, 1, x > 0);
      if (y + 1 < h && shows[at + w] !== here) between(at, w, y > 0);
    }
  }
  // Marked pixels, a row after another.
  const rowStart = new Int32Array(h + 1);
  const columns: number[] = [];
  for (let y = 0; y < h; y++) {
    rowStart[y] = columns.length;
    if (y === 0 || y === h - 1) continue;
    for (let x = 1; x < w - 1; x++) if (marks[y * w + x]) columns.push(x);
  }
  rowStart[h] = columns.length;
  const slotX = Int32Array.from(columns);
  const deep = new Float64Array(slotX.length * PLACES).fill(-Infinity);
  const parts = new Int32Array(slotX.length * PLACES);
  if (slotX.length) {
    for (const t of mine) {
      const q = t * 3;
      const [i, j, k] = [triangles[q], triangles[q + 1], triangles[q + 2]];
      const area =
        (sx[j] - sx[i]) * (sy[k] - sy[i]) - (sx[k] - sx[i]) * (sy[j] - sy[i]);
      if (Math.abs(area) < 1e-12) continue;
      const by = 1 / area;
      const xMin = Math.floor(Math.min(sx[i], sx[j], sx[k]) - x0);
      const xMax = Math.floor(Math.max(sx[i], sx[j], sx[k]) - x0);
      const yMin = Math.max(1, Math.floor(Math.min(sy[i], sy[j], sy[k]) - y0));
      const yMax = Math.min(
        h - 2,
        Math.floor(Math.max(sy[i], sy[j], sy[k]) - y0),
      );
      const jx = (sy[k] - sy[i]) * by;
      const jy = -(sx[k] - sx[i]) * by;
      const kx = -(sy[j] - sy[i]) * by;
      const ky = (sx[j] - sx[i]) * by;
      const nj = near[j] - near[i];
      const nk = near[k] - near[i];
      for (let y = yMin; y <= yMax; y++) {
        const end = rowStart[y + 1];
        for (
          let slot = firstFrom(slotX, rowStart[y], end, xMin);
          slot < end && slotX[slot] <= xMax;
          slot++
        ) {
          const px = slotX[slot] + x0 - sx[i];
          const py = y + y0 - sy[i];
          for (let s = 0, at = slot * PLACES; s < PLACES; s++, at++) {
            const dx = px + PLACE_X[s];
            const dy = py + PLACE_Y[s];
            const lj = dx * jx + dy * jy;
            const lk = dx * kx + dy * ky;
            if (lj < -HAIR || lk < -HAIR || lj + lk > 1 + HAIR) continue;
            const z = near[i] + lj * nj + lk * nk;
            if (z > deep[at]) {
              deep[at] = z;
              parts[at] = t + 1;
            }
          }
        }
      }
    }
    flats.forEach((face, index) => {
      if (face.bottom < y0 || face.top > y0 + h) return;
      const plane = planes[index];
      if (!plane) return;
      // A place's row at a time, 32 to a pixel, where a pixel is marked.
      const spans = spansOf(
        face,
        y0 + PLACE_Y[0],
        1 / PLACES,
        h * PLACES,
        (k) => rowStart[(k >> 5) + 1] > rowStart[k >> 5],
      );
      for (let y = 1; y < h - 1; y++) {
        const end = rowStart[y + 1];
        if (rowStart[y] === end) continue;
        for (let s = 0; s < PLACES; s++) {
          const cuts = spans[y * PLACES + s];
          const py = y + y0 + PLACE_Y[s];
          for (let k = 0; k + 1 < cuts.length; k += 2) {
            const from = cuts[k] - x0 - PLACE_X[s];
            const to = cuts[k + 1] - x0 - PLACE_X[s];
            for (
              let slot = firstFrom(slotX, rowStart[y], end, Math.ceil(from));
              slot < end && slotX[slot] < to;
              slot++
            ) {
              const px = slotX[slot] + x0 + PLACE_X[s];
              const z = plane.at + plane.byX * px + plane.byY * py;
              const at = slot * PLACES + s;
              if (z > deep[at]) {
                deep[at] = z;
                parts[at] = -(index + 1);
              }
            }
          }
        }
      }
    });
  }

  const shade = shader(seen, paint);
  // A flat face with nothing on it is one color all over.
  const plain = flats.map((face, index) => {
    if (paint.art[face.mapped]) return null;
    const color = new Float64Array(3);
    shade(-(index + 1), 0, 0, color);
    return color;
  });
  const data = new Uint8ClampedArray(width * height * 4);
  const out = new Float64Array(3);
  const sum = new Float64Array(3);
  for (let y = 1; y < h - 1; y++) {
    let slot = rowStart[y];
    const end = rowStart[y + 1];
    for (let x = 1; x < w - 1; x++) {
      const at = ((y - 1) * width + x - 1) * 4;
      if (slot < end && slotX[slot] === x) {
        // What shows in it, each part shaded in the middle of its places.
        const from = slot * PLACES;
        slot++;
        let covered = 0;
        sum.fill(0);
        for (let s = 0; s < PLACES; s++) {
          const part = parts[from + s];
          if (!part) continue;
          let places = 0;
          let mx = 0;
          let my = 0;
          for (let r = s; r < PLACES; r++) {
            if (parts[from + r] !== part) continue;
            places++;
            mx += PLACE_X[r];
            my += PLACE_Y[r];
            parts[from + r] = 0;
          }
          shade(part, x + x0 + mx / places, y + y0 + my / places, out);
          covered += places;
          for (let c = 0; c < 3; c++) sum[c] += out[c] * places;
        }
        if (!covered) continue;
        for (let c = 0; c < 3; c++) data[at + c] = sum[c] / covered;
        data[at + 3] = (covered / PLACES) * 255;
        continue;
      }
      const part = shows[y * w + x];
      if (!part) continue;
      let shaded = part < 0 ? plain[-part - 1] : null;
      if (!shaded) {
        shade(part, x + x0 + 0.5, y + y0 + 0.5, out);
        shaded = out;
      }
      data[at] = shaded[0];
      data[at + 1] = shaded[1];
      data[at + 2] = shaded[2];
      data[at + 3] = 255;
    }
  }
  return { x: left, y: top, width, height, data };
}

/** Room past a triangle's side, so two that share one leave no gap. */
const HAIR = 1e-7;

/** The first of the sorted `list`, from `start` to `end`, at least `x`. */
function firstFrom(list: Int32Array, start: number, end: number, x: number) {
  let [low, high] = [start, end];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (list[middle] < x) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** A value at three places as a plane over the picture; null edge on. */
function planeOf(x: Float64Array, y: Float64Array, value: Float64Array) {
  const area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
  if (Math.abs(area) < 1e-9) return null;
  const [d1, d2] = [value[1] - value[0], value[2] - value[0]];
  const byX = (d1 * (y[2] - y[0]) - d2 * (y[1] - y[0])) / area;
  const byY = (d2 * (x[1] - x[0]) - d1 * (x[2] - x[0])) / area;
  return { at: value[0] - byX * x[0] - byY * y[0], byX, byY };
}

/** Where a flat face's loops cross rows `first + k·step` (k to `count`), in order: inside between each two. */
function spansOf(
  face: SeenFlat,
  first: number,
  step: number,
  count: number,
  wanted: (row: number) => boolean = () => true,
) {
  const spans: number[][] = Array.from({ length: count }, () => []);
  for (const { x, y } of face.loops) {
    const n = x.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [a, b] = y[i] < y[j] ? [i, j] : [j, i];
      const from = Math.max(0, Math.ceil((y[a] - first) / step));
      const to = Math.min(count - 1, Math.ceil((y[b] - first) / step) - 1);
      const slope = (x[b] - x[a]) / (y[b] - y[a] || 1);
      for (let k = from; k <= to; k++) {
        if (wanted(k)) spans[k].push(x[a] + slope * (first + k * step - y[a]));
      }
    }
  }
  for (const row of spans)
    if (row.length > 2) row.sort((a, b) => a - b);
    else if (row.length === 2 && row[0] > row[1]) row.reverse();
  return spans;
}

/** Marks the pixels the object's own edges pass, and those beside. */
function markEdges(
  seen: SeenSolid,
  marks: Uint8Array,
  x0: number,
  y0: number,
  w: number,
  h: number,
) {
  for (const { x, y } of seen.edges) {
    for (let i = 0; i + 1 < x.length; i++) {
      let [ax, ay, bx, by] = [
        x[i] - x0,
        y[i] - y0,
        x[i + 1] - x0,
        y[i + 1] - y0,
      ];
      if (Math.max(ay, by) < -1 || Math.min(ay, by) > h + 1) continue;
      if (Math.max(ax, bx) < -1 || Math.min(ax, bx) > w + 1) continue;
      // Along the way it goes most, the pixel it is in and one each side.
      const steep = Math.abs(by - ay) > Math.abs(bx - ax);
      if (steep) [ax, ay, bx, by] = [ay, ax, by, bx];
      if (ax > bx) [ax, ay, bx, by] = [bx, by, ax, ay];
      const slope = bx > ax ? (by - ay) / (bx - ax) : 0;
      const long = steep ? h : w;
      const wide = steep ? w : h;
      const from = Math.max(0, Math.floor(ax));
      const to = Math.min(long - 1, Math.floor(bx));
      for (let u = from; u <= to; u++) {
        const v = ay + slope * (Math.max(ax, Math.min(bx, u + 0.5)) - ax);
        const at = Math.floor(v);
        for (let k = at - 1; k <= at + 1; k++) {
          if (k < 0 || k >= wide) continue;
          marks[steep ? u * w + k : k * w + u] = 1;
        }
      }
    }
  }
}

/** The color of a part of the object at a place on the picture. */
function shader(seen: SeenSolid, paint: SolidPaint) {
  const { mesh, corners, normals, flats, sides, eye } = seen;
  const { triangles, surface, sheets, mapped } = mesh;
  const { color, shade, light, art } = paint;
  const [lx, ly, lz] = light.toward;
  const reach = Math.hypot(lx, ly, lz + 1) || 1;
  const [hx, hy, hz] = [lx / reach, ly / reach, (lz + 1) / reach];
  const seenOn = new Float64Array(4);
  const uv = new Float64Array(2);
  /** Where on the artwork's surface the picture's x, y is, on this part. */
  const surfaceAt = (
    from: Seen,
    [i, j, k]: readonly number[],
    of: ArrayLike<number>,
    x: number,
    y: number,
  ) => {
    const [ax, ay] = [from.x[i], from.y[i]];
    const area =
      (from.x[j] - ax) * (from.y[k] - ay) - (from.x[k] - ax) * (from.y[j] - ay);
    const lj =
      ((x - ax) * (from.y[k] - ay) - (from.x[k] - ax) * (y - ay)) / area;
    const lk =
      ((from.x[j] - ax) * (y - ay) - (x - ax) * (from.y[j] - ay)) / area;
    const wi = (1 - lj - lk) * from.weight[i];
    const wj = lj * from.weight[j];
    const wk = lk * from.weight[k];
    const all = wi + wj + wk;
    uv[0] = (of[i * 2] * wi + of[j * 2] * wj + of[k * 2] * wk) / all;
    uv[1] =
      (of[i * 2 + 1] * wi + of[j * 2 + 1] * wj + of[k * 2 + 1] * wk) / all;
  };
  const FRAME = [0, 1, 2];
  return (part: number, x: number, y: number, out: Float64Array) => {
    let nx: number;
    let ny: number;
    let nz: number;
    let on: Seen;
    let three: readonly number[];
    let of: ArrayLike<number>;
    let laid: SolidArt | null;
    if (part > 0) {
      const t = part - 1;
      const i = triangles[t * 3];
      const j = triangles[t * 3 + 1];
      const k = triangles[t * 3 + 2];
      const ax = corners.x[i];
      const ay = corners.y[i];
      const bx = corners.x[j] - ax;
      const by = corners.y[j] - ay;
      const cx = corners.x[k] - ax;
      const cy = corners.y[k] - ay;
      const area = bx * cy - cx * by;
      const lj = ((x - ax) * cy - cx * (y - ay)) / area;
      const lk = (bx * (y - ay) - (x - ax) * by) / area;
      let wi = 1 - lj - lk;
      let wj = lj;
      let wk = lk;
      if (eye) {
        wi *= corners.weight[i];
        wj *= corners.weight[j];
        wk *= corners.weight[k];
      }
      nx = normals[i * 3] * wi + normals[j * 3] * wj + normals[k * 3] * wk;
      ny =
        normals[i * 3 + 1] * wi +
        normals[j * 3 + 1] * wj +
        normals[k * 3 + 1] * wk;
      nz =
        normals[i * 3 + 2] * wi +
        normals[j * 3 + 2] * wj +
        normals[k * 3 + 2] * wk;
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz) * sides[t] || 1;
      nx /= length;
      ny /= length;
      nz /= length;
      on = corners;
      of = surface;
      laid = (sides[t] > 0 && art[mapped[sheets[t]]]) || null;
      three = laid ? [i, j, k] : FRAME;
    } else {
      const face = flats[-part - 1];
      nx = face.normal[0];
      ny = face.normal[1];
      nz = face.normal[2];
      on = face.frame;
      three = FRAME;
      of = face.surface;
      laid = art[face.mapped] ?? null;
    }
    const diffuse = Math.max(0, nx * lx + ny * ly + nz * lz);
    const lit = Math.min(
      1,
      light.ambient + (1 - light.ambient) * light.intensity * diffuse,
    );
    const toward = Math.max(0, nx * hx + ny * hy + nz * hz);
    const two = toward * toward;
    const four = two * two;
    const eight = four * four;
    const shine = Math.min(
      1,
      light.highlight * eight * eight * eight * diffuse,
    );
    let r = color[0];
    let g = color[1];
    let b = color[2];
    if (laid) {
      surfaceAt(on, three, of, x + 1, y);
      const [ax, ay] = uv;
      surfaceAt(on, three, of, x, y + 1);
      const [bx, by] = uv;
      surfaceAt(on, three, of, x, y);
      const [u, v] = uv;
      if (sampleArt(laid, u, v, ax - u, ay - v, bx - u, by - v, seenOn)) {
        const through = 1 - seenOn[3];
        r = seenOn[0] + r * through;
        g = seenOn[1] + g * through;
        b = seenOn[2] + b * through;
      }
    }
    r = shade[0] + (r - shade[0]) * lit;
    g = shade[1] + (g - shade[1]) * lit;
    b = shade[2] + (b - shade[2]) * lit;
    out[0] = r + (255 - r) * shine;
    out[1] = g + (255 - g) * shine;
    out[2] = b + (255 - b) * shine;
  };
}

/** Most places along a slanted pixel's footprint. */
const ALONG = 16;

/**
 * Artwork at `u`, `v` of the surface, averaged over what a pixel covers
 * there (its two sides `a` and `b`): premultiplied 0–255, alpha 0–1.
 * False where there is none.
 */
function sampleArt(
  art: SolidArt,
  u: number,
  v: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  out: Float64Array,
): boolean {
  let across = u - art.left;
  if (art.round)
    across -=
      Math.floor((across + (art.round - art.width) / 2) / art.round) *
      art.round;
  const base = art.levels[0];
  const kx = base.width / art.width;
  const ky = base.height / art.height;
  const x = across * kx;
  const y = (v - art.top) * ky;
  const sideA = Math.hypot(ax * kx, ay * ky);
  const sideB = Math.hypot(bx * kx, by * ky);
  const long = Math.max(sideA, sideB, 1e-6);
  const short = Math.max(Math.min(sideA, sideB), long / ALONG);
  if (
    x < -long ||
    y < -long ||
    x > base.width + long ||
    y > base.height + long
  ) {
    return false;
  }
  const [dx, dy] = sideA >= sideB ? [ax * kx, ay * ky] : [bx * kx, by * ky];
  const taps = Math.max(1, Math.ceil(long / short - 1e-6));
  const level = Math.min(
    art.levels.length - 1,
    Math.max(0, Math.log2(Math.max(1, short))),
  );
  const low = Math.floor(level);
  const mix = level - low;
  out.fill(0);
  for (let k = 0; k < taps; k++) {
    const t = (k + 0.5) / taps - 0.5;
    read(art.levels[low], low, x + dx * t, y + dy * t, (1 - mix) / taps, out);
    if (mix > 0) {
      read(
        art.levels[low + 1],
        low + 1,
        x + dx * t,
        y + dy * t,
        mix / taps,
        out,
      );
    }
  }
  return out[3] > 0;
}

/** Adds a level at x, y (of the first level's pixels), between its four pixels; clear outside. */
function read(
  level: SolidArt['levels'][number],
  down: number,
  x: number,
  y: number,
  by: number,
  out: Float64Array,
) {
  const scale = 1 / 2 ** down;
  const px = x * scale - 0.5;
  const py = y * scale - 0.5;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const { width, height, data } = level;
  for (let k = 0; k < 4; k++) {
    const cx = ix + (k & 1);
    const cy = iy + (k >> 1);
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
    const share = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy) * by;
    const at = (cy * width + cx) * 4;
    out[0] += data[at] * share;
    out[1] += data[at + 1] * share;
    out[2] += data[at + 2] * share;
    out[3] += (data[at + 3] / 255) * share;
  }
}
