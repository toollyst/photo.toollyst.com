import type { PathData, PathXY } from '../path/vector-path';
import type { BevelShape, ThreeDSettings } from '../three-d';
import type { Rect } from '../types';
import { type Outline, type OutlinePoint, outlinesOf } from './outline';
import { type Pillow, pillowOf, puff } from './pillow';

/*
 * A 3D object as surfaces, before it is turned: an outline laid flat,
 * extruded, revolved or inflated (`ThreeDSettings`), as triangles whose
 * corners carry the way the surface really faces there (so light runs
 * smoothly over them), flat faces kept whole as outlines, and the lines
 * where it has an edge. In pixels around the box's middle, z toward the
 * eye. The same whichever way it is turned or lit, so it is made once.
 * Pure.
 */

/** A flat face: its loops (even-odd), and the three points that say its plane. */
export type FlatFace = {
  /** x, y, z of each point, a loop after another. */
  loops: Float32Array[];
  normal: [number, number, number];
  /** Three corners of its plane, and where artwork's surface is there. */
  frame: { at: [number, number, number]; u: number; v: number }[];
  /** Which artwork is laid on it (`SolidMesh.surfaces`); −1 none. */
  mapped: number;
};

/** A surface artwork is laid on: its box, flat, and whether it comes round to itself. */
export type ArtSurface = Rect & { round: boolean };

/** Which of an object's surfaces artwork lies on: its front, or a side. */
export const FRONT = 0;
export const SIDE = 1;

export type SolidMesh = {
  /** x, y, z a corner. */
  points: Float32Array;
  normals: Float32Array;
  /** Where on the artwork's surface a corner is, when it is on it. */
  surface: Float32Array;
  /** Three corners a triangle. */
  triangles: Uint32Array;
  /** Which surface a triangle is of: two meet at an edge. */
  sheets: Uint8Array;
  /** Which artwork a sheet has laid on it; −1 none. */
  mapped: number[];
  flats: FlatFace[];
  /** Nothing of its inside is ever seen: what faces away needs no drawing. */
  closed: boolean;
  /** Lines the object has an edge along: x, y, z a point. */
  edges: Float32Array[];
  /** What artwork lies on: the front (a revolve's side unrolled), and a side. */
  surfaces: (ArtSurface | null)[];
};

type Vec = [number, number, number];
const RAD = Math.PI / 180;

/** Corners and triangles gathered; typed once done. */
class Builder {
  points: number[] = [];
  normals: number[] = [];
  surface: number[] = [];
  triangles: number[] = [];
  sheets: number[] = [];
  mapped: number[] = [];
  flats: FlatFace[] = [];
  edges: Float32Array[] = [];
  closed = false;

  sheet(mapped = -1) {
    this.mapped.push(mapped);
    return this.mapped.length - 1;
  }

  corner(p: Vec, n: Vec, u = 0, v = 0) {
    this.points.push(p[0], p[1], p[2]);
    const length = Math.hypot(n[0], n[1], n[2]) || 1;
    this.normals.push(n[0] / length, n[1] / length, n[2] / length);
    this.surface.push(u, v);
    return this.points.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number, sheet: number) {
    this.triangles.push(a, b, c);
    this.sheets.push(sheet);
  }

  done(surfaces: SolidMesh['surfaces']): SolidMesh {
    return {
      points: Float32Array.from(this.points),
      normals: Float32Array.from(this.normals),
      surface: Float32Array.from(this.surface),
      triangles: Uint32Array.from(this.triangles),
      sheets: Uint8Array.from(this.sheets),
      mapped: this.mapped,
      flats: this.flats,
      closed: this.closed,
      edges: this.edges,
      surfaces,
    };
  }
}

const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const boxOf = (loops: readonly (readonly PathXY[])[]) => {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const loop of loops) {
    for (const { x, y } of loop) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
};

/** A flat face of `loops` where `put` puts them, facing `normal`. */
function flatFace(
  loops: readonly (readonly PathXY[])[],
  put: (x: number, y: number) => Vec,
  normal: Vec,
  mapped = -1,
): FlatFace {
  const box = boxOf(loops);
  const across = Math.max(box.width, 1);
  const down = Math.max(box.height, 1);
  return {
    loops: loops.map((loop) =>
      Float32Array.from(loop.flatMap((p) => put(p.x, p.y))),
    ),
    normal,
    frame: [
      [box.x, box.y],
      [box.x + across, box.y],
      [box.x, box.y + down],
    ].map(([u, v]) => ({ at: put(u, v), u, v })),
    mapped,
  };
}

/**
 * The columns a surface along an outline has: each point once, or twice
 * where it has a corner (one facing each way, `gap` between them).
 */
type Column = { point: number; dx: number; dy: number; gap: boolean };

function columnsOf({ points, closed }: Outline): Column[] {
  const made: Column[] = [];
  const add = (index: number, side: 'in' | 'out' | 'both', gap = false) => {
    const p = points[index];
    const [dx, dy] =
      side === 'in'
        ? [p.inX, p.inY]
        : side === 'out'
          ? [p.outX, p.outY]
          : [p.inX + p.outX, p.inY + p.outY];
    made.push({ point: index, dx, dy, gap });
  };
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const open = !closed && (i === 0 || i === n - 1);
    if (open) add(i, i ? 'in' : 'out');
    else if (!points[i].corner) add(i, 'both');
    else {
      if (i || !closed) add(i, 'in');
      add(i, 'out', i > 0);
    }
  }
  // Closed: back to its first point.
  if (closed) add(0, points[0].corner ? 'in' : 'both');
  return made;
}

/** A step of an extrusion's side from its front to its back. */
type Ring = {
  inset: number;
  z: number;
  /** The way the profile goes here (in, along z), before and after. */
  before: [number, number];
  after: [number, number];
};

const CORNER = Math.cos((20 * Math.PI) / 180);

/** A bevel's profile from the side (0, 0) to the face (1, 1): in, up, and the way it goes. */
function bevelSteps(shape: BevelShape, fine: number) {
  type Step = [number, number, number, number];
  if (shape === 'step') {
    return [
      [
        [0, 0, 0, 1],
        [0, 0.5, 0, 1],
      ],
      [
        [0, 0.5, 1, 0],
        [0.5, 0.5, 1, 0],
      ],
      [
        [0.5, 0.5, 0, 1],
        [0.5, 1, 0, 1],
      ],
      [
        [0.5, 1, 1, 0],
        [1, 1, 1, 0],
      ],
    ] as Step[][];
  }
  if (shape === 'classic') {
    return [
      [
        [0, 0, 1, 1],
        [1, 1, 1, 1],
      ],
    ] as Step[][];
  }
  return [
    Array.from({ length: fine + 1 }, (_, k): Step => {
      const angle = (k / fine) * (Math.PI / 2);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      return shape === 'round' ? [1 - c, s, s, c] : [s, 1 - c, c, s];
    }),
  ];
}

/** The rings of an extrusion, front to back: its bevel's, its side's, its back bevel's. */
function ringsOf(
  depth: number,
  bevel: {
    shape: BevelShape;
    width: number;
    height: number;
    both: boolean;
  } | null,
  sides: number,
): Ring[] {
  const half = depth / 2;
  // Runs of the profile, each smooth in itself: [inset, z, way in, way z].
  const runs: [number, number, number, number][][] = [];
  const fine = bevel
    ? Math.min(
        48,
        Math.max(
          8,
          Math.ceil(Math.sqrt(Math.max(bevel.width, bevel.height)) * 3),
        ),
      )
    : 0;
  const steps = bevel ? bevelSteps(bevel.shape, fine) : [];
  const top = bevel ? half - bevel.height : half;
  const bottom = bevel?.both ? -half + bevel.height : -half;
  if (bevel) {
    for (const run of [...steps].reverse()) {
      runs.push(
        [...run]
          .reverse()
          .map(([inset, up, dIn, dUp]) => [
            inset * bevel.width,
            top + up * bevel.height,
            -dIn * bevel.width,
            -dUp * bevel.height,
          ]),
      );
    }
  }
  if (top - bottom > 1e-6) {
    runs.push(
      Array.from({ length: sides + 1 }, (_, k) => [
        0,
        top - ((top - bottom) * k) / sides,
        0,
        -1,
      ]),
    );
  }
  if (bevel?.both) {
    for (const run of steps) {
      runs.push(
        run.map(([inset, up, dIn, dUp]) => [
          inset * bevel.width,
          bottom - up * bevel.height,
          dIn * bevel.width,
          -dUp * bevel.height,
        ]),
      );
    }
  }
  const unit = (x: number, y: number): [number, number] => {
    const length = Math.hypot(x, y) || 1;
    return [x / length, y / length];
  };
  const rings: Ring[] = [];
  for (const run of runs) {
    run.forEach(([inset, z, dIn, dZ], k) => {
      const way = unit(dIn, dZ);
      const last = rings[rings.length - 1];
      // Where one run ends the next begins: one ring, smooth or an edge.
      if (!k && last) {
        last.after = way;
        return;
      }
      rings.push({ inset, z, before: way, after: way });
    });
  }
  return rings;
}

/** A side of an extrusion: a stretch of an outline from corner to corner. */
type Wall = {
  outline: number;
  /** Which stretch of it, in the order its columns come. */
  run: number;
  length: number;
  /** It is passed the way a clock goes. */
  clockwise: boolean;
  faces: 'right' | 'left' | 'up' | 'down';
};

/**
 * The side `which` of an extrusion: counted the way a clock goes, from the
 * one that faces most to the right (1), the outline round the most first,
 * and round again past the last.
 */
function wallOf(outlines: readonly Outline[], which: number): Wall | null {
  const rounds = outlines.map(({ points }, outline) => {
    let area = 0;
    const walls: (Wall & { toRight: number })[] = [];
    const clockwise = inSide(outlines[outline], outlines) > 0;
    let from = 0;
    let length = 0;
    const finish = (to: number) => {
      const [a, b] = [points[from], points[to % points.length]];
      const way = clockwise ? 1 : -1;
      const reach = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      // Out: right of the way it is passed. All round (no corner): neither.
      const [nx, ny] = [
        ((b.y - a.y) / reach) * way,
        ((a.x - b.x) / reach) * way,
      ];
      walls.push({
        outline,
        run: walls.length,
        length,
        clockwise,
        faces:
          Math.abs(nx) > Math.abs(ny)
            ? nx > 0
              ? 'right'
              : 'left'
            : ny > 0
              ? 'down'
              : 'up',
        toRight: nx,
      });
      from = to % points.length;
      length = 0;
    };
    points.forEach((a, i) => {
      const next = (i + 1) % points.length;
      const b = points[next];
      area += (a.x * b.y - b.x * a.y) / 2;
      length += Math.hypot(b.x - a.x, b.y - a.y);
      if (points[next].corner || next === 0) finish(i + 1);
    });
    const order = clockwise ? walls : [...walls].reverse();
    const first = order.reduce(
      (best, wall, i) => (wall.toRight > order[best].toRight + 1e-6 ? i : best),
      0,
    );
    return {
      area: Math.abs(area),
      walls: [...order.slice(first), ...order.slice(0, first)],
    };
  });
  const all = rounds.sort((a, b) => b.area - a.area).flatMap((r) => r.walls);
  if (!all.length) return null;
  return all[
    (((Math.round(which) - 1) % all.length) + all.length) % all.length
  ];
}

/** The box of a side, flat, as it is seen from there: upright, the front beside or below it. */
const wallBox = ({ faces, length }: Wall, depth: number): Rect =>
  faces === 'right' || faces === 'left'
    ? { x: 0, y: 0, width: depth, height: length }
    : { x: 0, y: 0, width: length, height: depth };

/** The box of side `which` of `path` extruded `depth`, for what is laid on it; null for none. */
export function extrudedSide(
  path: PathData,
  depth: number,
  which: number,
): Rect | null {
  const closed = outlinesOf(path).filter((outline) => outline.closed);
  const wall = wallOf(closed, which);
  return wall && depth > 0 ? wallBox(wall, depth) : null;
}

/** How many sides `path` has extruded, corner to corner. */
export const sidesOf = (path: PathData): number =>
  outlinesOf(path)
    .filter((outline) => outline.closed)
    .reduce(
      (sum, { points }) =>
        sum + Math.max(1, points.filter((point) => point.corner).length),
      0,
    );

/** Where on a side's box a point `along` it and `back` from the front is. */
function wallPlace(
  { faces, length, clockwise }: Wall,
  depth: number,
  along: number,
  back: number,
): [number, number] {
  const s = clockwise ? along : length - along;
  switch (faces) {
    case 'right':
      return [back, s];
    case 'left':
      return [depth - back, length - s];
    case 'up':
      return [s, depth - back];
    default:
      return [length - s, back];
  }
}

/** How far along a side each column of its outline is; −1 off it. */
function alongWall(
  { points }: Outline,
  columns: readonly Column[],
  wall: Wall,
): number[] {
  let run = 0;
  let along = 0;
  return columns.map(({ point, gap }, k) => {
    if (gap) {
      run++;
      along = 0;
    } else if (k) {
      const [a, b] = [points[columns[k - 1].point], points[point]];
      along += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return run === wall.run ? along : -1;
  });
}

/** Which side of an outline is in: 1 its left (−y, x), −1 its right. */
function inwardOf({ points }: Outline, moved: readonly PathXY[]) {
  let sum = 0;
  points.forEach((p, i) => {
    const to = moved[i];
    sum += -p.outY * (to.x - p.x) + p.outX * (to.y - p.y);
  });
  return sum < 0 ? -1 : 1;
}

/** The front, sides and back of an outline laid flat or extruded. */
function extruded(
  to: Builder,
  outlines: readonly Outline[],
  settings: ThreeDSettings,
  insetBy: (outlines: readonly Outline[], width: number) => PathXY[][],
  fits: (outlines: readonly Outline[], width: number) => number,
): SolidMesh['surfaces'] {
  const flat = settings.kind === 'plane';
  const depth = flat ? 0 : Math.max(0, settings.depth);
  const half = depth / 2;
  const twist = flat ? 0 : (settings.twist ?? 0) * RAD;
  const taper = flat ? 1 : Math.max(0.01, Math.min(1, settings.taper ?? 1));
  const asked = depth > 0 ? settings.bevel : undefined;
  const width = asked && asked.width > 0 ? fits(outlines, asked.width) : 0;
  const high = asked
    ? Math.max(0, Math.min(asked.height, asked.bothSides ? half : depth))
    : 0;
  const bevel =
    asked && width > 0 && high > 0
      ? { shape: asked.shape, width, height: high, both: !!asked.bothSides }
      : null;
  const insets = new Map<number, PathXY[][]>();
  const loopsAt = (inset: number) => {
    let found = insets.get(inset);
    if (!found) {
      found =
        inset > 0 ? insetBy(outlines, inset) : outlines.map((o) => o.points);
      insets.set(inset, found);
    }
    return found;
  };
  // As far to the back as `z` is, it is turned and narrowed.
  const turnAt = (z: number) => {
    const t = depth > 0 ? (half - z) / depth : 0;
    const scale = 1 + (taper - 1) * t;
    return {
      scale,
      cos: Math.cos(twist * t),
      sin: Math.sin(twist * t),
    };
  };
  const put =
    (z: number) =>
    (x: number, y: number): Vec => {
      const { scale, cos, sin } = turnAt(z);
      return [(x * cos - y * sin) * scale, (x * sin + y * cos) * scale, z];
    };
  const front = loopsAt(width);
  if (flat || settings.cap) {
    to.flats.push(flatFace(front, put(half), [0, 0, 1], FRONT));
    if (depth > 0) {
      to.flats.push(
        flatFace(loopsAt(bevel?.both ? width : 0), put(-half), [0, 0, -1]),
      );
    }
  }
  if (flat || !(depth > 0)) {
    for (const loop of to.flats[0]?.loops ?? []) to.edges.push(ringed(loop));
    return [{ ...boxOf(front), round: false }];
  }
  to.closed = settings.cap;
  const rings = ringsOf(
    depth,
    bevel,
    twist ? Math.max(1, Math.ceil(Math.abs(twist) / (3 * RAD))) : 1,
  );
  // How fast the side turns and widens toward the eye.
  const turns = twist / depth;
  const narrows = (1 - taper) / depth;
  const sheet = to.sheet();
  const wall = settings.side ? wallOf(outlines, settings.side) : null;
  const onWall = wall ? to.sheet(SIDE) : sheet;
  outlines.forEach((outline, index) => {
    const columns = columnsOf(outline);
    // How far along the side artwork lies on each column is; −1 off it.
    const along =
      wall?.outline === index ? alongWall(outline, columns, wall) : null;
    // Each ring's points.
    const at = rings.map(({ inset, z }) => {
      const place = put(z);
      const points = loopsAt(inset)[index];
      return points.map((p) => place(p.x, p.y));
    });
    let previous: number[] | null = null;
    const out = -inSide(outline, outlines);
    const inward = width > 0 ? inwardOf(outline, loopsAt(width)[index]) : 1;
    const row = (r: number, side: 'before' | 'after' | 'both') => {
      const ring = rings[r];
      const { scale, cos, sin } = turnAt(ring.z);
      const { before, after } = ring;
      const [dIn, dZ] =
        side === 'both'
          ? [before[0] + after[0], before[1] + after[1]]
          : ring[side];
      return columns.map(({ point, dx, dy }, k) => {
        const p = at[r][point];
        // Along the outline, turned as the ring is, and into the shape.
        const length = Math.hypot(dx, dy) || 1;
        const x = (dx * cos - dy * sin) / length;
        const y = (dx * sin + dy * cos) / length;
        const into = inward * scale * dIn;
        // Down the side: in by the bevel, and as the twist and taper move it.
        const down: Vec = [
          -y * into + dZ * ((narrows / scale) * p[0] + turns * p[1]),
          x * into + dZ * ((narrows / scale) * p[1] - turns * p[0]),
          dZ,
        ];
        const [u, v] =
          wall && along
            ? wallPlace(wall, depth, along[k], half - ring.z)
            : [0, 0];
        // Out of the shape: the side artwork shows on.
        const [nx, ny, nz] = cross([x, y, 0], down);
        return to.corner(p, [nx * out, ny * out, nz * out], u, v);
      });
    };
    const join = (a: number[], b: number[], side: boolean) => {
      for (let i = 0; i + 1 < columns.length; i++) {
        if (columns[i + 1].gap) continue;
        const on =
          side && along && along[i] >= 0 && along[i + 1] >= 0 ? onWall : sheet;
        to.triangle(a[i], a[i + 1], b[i + 1], on);
        to.triangle(a[i], b[i + 1], b[i], on);
      }
    };
    rings.forEach((ring, r) => {
      const first = r === 0;
      const last = r === rings.length - 1;
      const smooth =
        ring.before[0] * ring.after[0] + ring.before[1] * ring.after[1] >
        CORNER;
      const edge = first || last || !smooth;
      if (edge) to.edges.push(ringed(Float32Array.from(at[r].flat())));
      const into = first ? null : row(r, edge ? 'before' : 'both');
      if (previous && into) {
        join(previous, into, !ring.inset && !rings[r - 1].inset);
      }
      previous = last ? null : edge || !into ? row(r, 'after') : into;
    });
    // Its corners run down its side.
    outline.points.forEach((point, i) => {
      if (point.corner)
        to.edges.push(Float32Array.from(at.flatMap((points) => points[i])));
    });
  });
  return [
    { ...boxOf(front), round: false },
    wall && { ...wallBox(wall, depth), round: false },
  ];
}

/** A loop's points with the first again at its end. */
function ringed(loop: Float32Array) {
  const made = new Float32Array(loop.length + 3);
  made.set(loop);
  made.set(loop.subarray(0, 3), loop.length);
  return made;
}

/** The stretch of the outlines, off the axis, artwork wraps round: how far along it each point is. */
export type SideRun = {
  outline: number;
  /** For each stretch of it (from point i on): how far along at its start; −1 off it. */
  start: Float64Array;
  length: number;
};

/** The longest run of the outlines off the axis `axis`, and how far along it each stretch is. */
export function sideRunOf(
  outlines: readonly Outline[],
  axis: number,
): SideRun | null {
  let best: SideRun | null = null;
  outlines.forEach(({ points, closed }, outline) => {
    const n = points.length;
    const segments = closed ? n : n - 1;
    const onAxis = (p: PathXY) => Math.abs(p.x - axis) < 1e-3;
    const off = (i: number) =>
      !(onAxis(points[i]) && onAxis(points[(i + 1) % n]));
    // Start just past a stretch on the axis, so the side is one run.
    let from = 0;
    for (let i = 0; closed && i < segments; i++) {
      if (!off(i)) {
        from = i + 1;
        break;
      }
    }
    let start = new Float64Array(n).fill(-1);
    let length = 0;
    const finish = () => {
      if (length > (best?.length ?? 0)) best = { outline, start, length };
      start = new Float64Array(n).fill(-1);
      length = 0;
    };
    for (let k = 0; k < segments; k++) {
      const i = (from + k) % n;
      if (!off(i)) {
        finish();
        continue;
      }
      const [a, b] = [points[i], points[(i + 1) % n]];
      start[i] = length;
      length += Math.hypot(b.x - a.x, b.y - a.y);
    }
    finish();
  });
  return best;
}

/** An outline turned round the axis `axis` (an x). */
function revolved(
  to: Builder,
  outlines: readonly Outline[],
  settings: ThreeDSettings,
  axis: number,
): SolidMesh['surfaces'] {
  const degrees = Math.max(1, Math.min(360, settings.revolve));
  const sweep = degrees * RAD;
  const whole = degrees >= 360;
  const widest = Math.max(
    1,
    ...outlines.flatMap(({ points }) =>
      points.map((p) => Math.abs(p.x - axis)),
    ),
  );
  // Fine enough that its rim is round to a tenth of a pixel.
  const turns = Math.min(
    720,
    Math.max(
      24,
      Math.ceil(sweep / 2 / Math.acos(1 - Math.min(0.5, 0.08 / widest))),
    ),
  );
  const run = sideRunOf(outlines, axis);
  const radius = run
    ? Math.max(
        ...outlines[run.outline].points
          .filter(
            (_, i, all) =>
              run.start[i] >= 0 ||
              run.start[(i - 1 + all.length) % all.length] >= 0,
          )
          .map((p) => Math.abs(p.x - axis)),
      )
    : 0;
  outlines.forEach((outline, index) => {
    const { points, closed } = outline;
    const columns = columnsOf(outline);
    const side = run?.outline === index ? run : null;
    const sheet = to.sheet(side ? FRONT : -1);
    // How far along the artwork a column is, coming in and going out.
    const n = points.length;
    const lengthTo = (i: number) => {
      const start = side?.start[(i - 1 + n) % n] ?? -1;
      const [a, b] = [points[(i - 1 + n) % n], points[i]];
      return start < 0 ? -1 : start + Math.hypot(b.x - a.x, b.y - a.y);
    };
    // Out of the shape; of an open line, away from the axis.
    const away = closed
      ? inSide(outline, outlines)
      : points.reduce(
            (sum, p, i) =>
              i ? sum + (p.y - points[i - 1].y) * (p.x - axis) : sum,
            0,
          ) < 0
        ? -1
        : 1;
    const rings: number[][] = [];
    for (let s = 0; s <= turns; s++) {
      const angle = (s / turns) * sweep;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      rings.push(
        columns.map(({ point, dx, dy }, k) => {
          const p = points[point];
          const r = p.x - axis;
          const last = k === columns.length - 1;
          const next = columns[k + 1];
          const out = side && !last && !next?.gap ? side.start[point] : -1;
          const v = out >= 0 ? out : side ? lengthTo(point) : 0;
          return to.corner(
            [r * cos, p.y, r * sin],
            [dy * cos * away, -dx * away, dy * sin * away],
            angle * radius,
            v,
          );
        }),
      );
    }
    // A stretch on the axis itself is no surface.
    for (let i = 0; i + 1 < columns.length; i++) {
      if (columns[i + 1].gap) continue;
      const [a, b] = [points[columns[i].point], points[columns[i + 1].point]];
      if (Math.abs(a.x - axis) < 1e-3 && Math.abs(b.x - axis) < 1e-3) continue;
      for (let s = 0; s < turns; s++) {
        const [near, far] = [rings[s], rings[s + 1]];
        to.triangle(near[i], near[i + 1], far[i + 1], sheet);
        to.triangle(near[i], far[i + 1], far[i], sheet);
      }
    }
    // Its corners run round it; an open line's ends too.
    points.forEach((p, i) => {
      const end = !closed && (i === 0 || i === n - 1);
      if (!p.corner && !end) return;
      const r = p.x - axis;
      if (Math.abs(r) < 1e-3) return;
      const line = new Float32Array((turns + 1) * 3);
      for (let s = 0; s <= turns; s++) {
        const angle = (s / turns) * sweep;
        line.set([r * Math.cos(angle), p.y, r * Math.sin(angle)], s * 3);
      }
      to.edges.push(line);
    });
  });
  const onAxis = (p: PathXY) => Math.abs(p.x - axis) < 1e-3;
  // Closed: whole round, of outlines filled or begun and ended on the axis;
  // cut open, its ends are.
  to.closed = outlines.every(
    ({ closed, points }) =>
      closed ||
      (whole && onAxis(points[0]) && onAxis(points[points.length - 1])),
  );
  // Turned part of the way, a filled outline is cut open: its two ends are faces.
  const closed = outlines.filter((outline) => outline.closed);
  if (!whole && closed.length) {
    for (const [angle, way] of [
      [0, -1],
      [sweep, 1],
    ]) {
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const face = flatFace(
        closed.map((outline) => outline.points),
        (x, y) => [(x - axis) * cos, y, (x - axis) * sin],
        [-sin * way, 0, cos * way],
      );
      to.flats.push(face);
      for (const loop of face.loops) to.edges.push(ringed(loop));
    }
  }
  return [
    run && radius > 0
      ? {
          x: 0,
          y: 0,
          width: sweep * radius,
          height: run.length,
          round: whole,
        }
      : null,
  ];
}

/** An inflated outline: its front puffed (`pillowOf`), its back too or flat. */
function inflated(
  to: Builder,
  outlines: readonly Outline[],
  settings: ThreeDSettings,
): SolidMesh['surfaces'] {
  const depth = Math.max(0, settings.depth);
  const pillow = depth > 0 ? pillowOf(outlines) : null;
  const box = boxOf(outlines.map((outline) => outline.points));
  const art = [{ ...box, round: false }];
  if (!pillow) {
    to.flats.push(
      flatFace(
        outlines.map((outline) => outline.points),
        (x, y) => [x, y, 0],
        [0, 0, 1],
        FRONT,
      ),
    );
    return art;
  }
  to.closed = true;
  const both = !!settings.bothSides;
  const volume = Math.max(0, Math.min(1, settings.volume ?? 0.5));
  const base = both ? 0 : -depth / 2;
  const front = to.sheet(FRONT);
  const back = both ? to.sheet() : -1;
  // Each corner of the surface on its front, and its mirror on its back.
  const mirrored: number[] = [];
  const add = (x: number, y: number, h: number, n: Vec) => {
    const made = to.corner([x, y, base + h], n, x, y);
    if (both) mirrored[made] = to.corner([x, y, -h], [n[0], n[1], -n[2]]);
    return made;
  };
  const face = (a: number, b: number, c: number) => {
    to.triangle(a, b, c, front);
    if (both) to.triangle(mirrored[a], mirrored[b], mirrored[c], back);
  };
  puffed(pillow, outlines, depth, volume, add, face);
  if (!both) {
    to.flats.push(
      flatFace(
        outlines.map((outline) => outline.points),
        (x, y) => [x, y, base],
        [0, 0, -1],
      ),
    );
  }
  for (const { points } of outlines) {
    to.edges.push(
      ringed(Float32Array.from(points.flatMap((p) => [p.x, p.y, base]))),
    );
  }
  return art;
}

/** Which side of an outline is inside `outlines` (even-odd): 1 its left (−y, x), −1 its right. */
function inSide({ points }: Outline, outlines: readonly Outline[]) {
  let longest = 0;
  let most = -1;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length > most) [longest, most] = [i, length];
  });
  const a = points[longest];
  const b = points[(longest + 1) % points.length];
  const x = (a.x + b.x) / 2 - (b.y - a.y) * 1e-3;
  const y = (a.y + b.y) / 2 + (b.x - a.x) * 1e-3;
  let odd = false;
  for (const { points: others } of outlines) {
    others.forEach((p, i) => {
      const q = others[(i + 1) % others.length];
      if (
        p.y > y !== q.y > y &&
        x < p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y)
      ) {
        odd = !odd;
      }
    });
  }
  return odd ? 1 : -1;
}

/** The way a puffed surface faces, from u and its slope (up is z). */
function facing(
  u: number,
  sx: number,
  sy: number,
  depth: number,
  volume: number,
): Vec {
  // z = depth · puff(u), its slope's halves times √u so the edge is finite.
  const root = Math.sqrt(Math.max(0, u));
  const by =
    depth *
    (volume / 2 +
      ((1 - volume) * root) / (2 * Math.sqrt(Math.max(1e-4, 1 - u))));
  return [-by * sx, -by * sy, root];
}

/**
 * The surface of a pillow, cell by cell: a cell the edge doesn't cross is
 * two triangles, one it does is cut along the edge into the parts inside.
 * A part's corners are on the edge (height 0) or on the cell's sides,
 * where the cell beside finds the same height, so no crack opens.
 */
function puffed(
  pillow: Pillow,
  outlines: readonly Outline[],
  depth: number,
  volume: number,
  add: (x: number, y: number, h: number, n: Vec) => number,
  face: (a: number, b: number, c: number) => void,
) {
  const { left, top, cell, columns, rows, inside, rise, slopeX, slopeY } =
    pillow;
  const w = columns + 1;
  const node = new Int32Array(rise.length).fill(-1);
  type Stop = { y: number; h: number; n: Vec };
  const heightAt = (at: number) => depth * puff(rise[at], volume);
  const normalAt = (at: number) =>
    facing(rise[at], slopeX[at], slopeY[at], depth, volume);
  const nodeAt = (r: number, c: number) => {
    const at = r * w + c;
    if (node[at] < 0) {
      node[at] = add(
        left + c * cell,
        top + r * cell,
        inside[at] ? heightAt(at) : 0,
        inside[at] ? normalAt(at) : [0, 0, 1],
      );
    }
    return node[at];
  };
  /** A stretch of the edge, and which side of it is in (1 its left). */
  type Edge = { a: OutlinePoint; b: OutlinePoint; way: number };
  // The edge's stretches by the row they pass.
  const passing: Edge[][] = Array.from({ length: rows }, () => []);
  for (const outline of outlines) {
    const { points } = outline;
    const way = inSide(outline, outlines);
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const r0 = Math.floor((Math.min(a.y, b.y) - top) / cell);
      const r1 = Math.floor((Math.max(a.y, b.y) - top) / cell);
      for (let r = Math.max(0, r0); r <= Math.min(rows - 1, r1); r++) {
        passing[r].push({ a, b, way });
      }
    }
  }
  const xOf = ({ a, b }: Edge, y: number) =>
    a.y === b.y ? a.x : a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
  // On the edge the surface stands straight up (round), or leans as steep as
  // u rises there: taken from the inside corner nearest.
  const rim = (edge: Edge, x: number, y: number, r: number, c: number): Vec => {
    const { a, b, way } = edge;
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = ((b.y - a.y) / length) * way;
    const ny = ((a.x - b.x) / length) * way;
    let slope = 0;
    let near = Infinity;
    // The corner inside nearest, in the cell or (a sliver) just round it.
    for (let round = 0; round < 3 && !slope; round++) {
      for (let k = r - round; k <= r + 1 + round; k++) {
        for (let l = c - round; l <= c + 1 + round; l++) {
          if (k < 0 || l < 0 || k > rows || l > columns) continue;
          const at = k * w + l;
          if (!inside[at]) continue;
          const d = (left + l * cell - x) ** 2 + (top + k * cell - y) ** 2;
          if (d >= near) continue;
          near = d;
          slope = Math.hypot(slopeX[at], slopeY[at]);
        }
      }
    }
    // A hair in, so a cone's edge leans as it rises and a round one stands.
    const u = Math.min(1, slope * cell * 0.1 * (1 - volume) ** 4);
    return slope
      ? facing(u, -nx * slope, -ny * slope, depth, volume)
      : [nx, ny, 0.1];
  };
  for (let r = 0; r < rows; r++) {
    const y0 = top + r * cell;
    const y1 = y0 + cell;
    const edges = passing[r];
    for (let c = 0; c < columns; c++) {
      const x0 = left + c * cell;
      const x1 = x0 + cell;
      const here = edges.filter((edge) => {
        const low = Math.max(y0, Math.min(edge.a.y, edge.b.y));
        const high = Math.min(y1, Math.max(edge.a.y, edge.b.y));
        if (low > high) return false;
        const [p, q] =
          edge.a.y === edge.b.y
            ? [edge.a.x, edge.b.x]
            : [xOf(edge, low), xOf(edge, high)];
        return Math.max(p, q) >= x0 && Math.min(p, q) <= x1;
      });
      const at = r * w + c;
      if (!here.length) {
        if (!inside[at]) continue;
        const [a, b, d, e] = [
          nodeAt(r, c),
          nodeAt(r, c + 1),
          nodeAt(r + 1, c),
          nodeAt(r + 1, c + 1),
        ];
        // Split along the way it bends least.
        if (
          Math.abs(rise[at] - rise[at + w + 1]) <
          Math.abs(rise[at + 1] - rise[at + w])
        ) {
          face(a, b, e);
          face(a, e, d);
        } else {
          face(a, b, d);
          face(b, e, d);
        }
        continue;
      }
      // Its two upright sides: heights between its corners and the edge.
      const side = (x: number, column: number): Stop[] => {
        const stops: Stop[] = [];
        for (const [row, y] of [
          [r, y0],
          [r + 1, y1],
        ]) {
          const k = row * w + column;
          if (inside[k]) stops.push({ y, h: heightAt(k), n: normalAt(k) });
        }
        for (const edge of here) {
          const { a, b } = edge;
          if (Math.max(a.x, b.x) < x || Math.min(a.x, b.x) > x || a.x === b.x)
            continue;
          const y = a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
          if (y < y0 || y > y1) continue;
          stops.push({ y, h: 0, n: rim(edge, x, y, r, c) });
        }
        return stops.sort((a, b) => a.y - b.y);
      };
      const sides = [side(x0, c), side(x1, c + 1)];
      const onSide = (which: 0 | 1, y: number): Stop => {
        const stops = sides[which];
        if (!stops.length) return { y, h: 0, n: [0, 0, 1] };
        let k = 0;
        while (k < stops.length - 1 && stops[k + 1].y <= y) k++;
        const a = stops[k];
        const b = stops[Math.min(stops.length - 1, k + 1)];
        const t =
          b.y > a.y ? Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y))) : 0;
        return {
          y,
          h: a.h + (b.h - a.h) * t,
          n: [0, 1, 2].map((i) => a.n[i] + (b.n[i] - a.n[i]) * t) as Vec,
        };
      };
      const cuts = [y0, y1];
      for (const { a, b } of here) {
        for (const p of [a, b]) {
          if (p.y > y0 && p.y < y1 && p.x >= x0 && p.x <= x1) cuts.push(p.y);
        }
        if (a.x === b.x) continue;
        for (const x of [x0, x1]) {
          const t = (x - a.x) / (b.x - a.x);
          const y = a.y + (b.y - a.y) * t;
          if (t > 0 && t < 1 && y > y0 && y < y1) cuts.push(y);
        }
      }
      cuts.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const [ya, yb] = [cuts[k], cuts[k + 1]];
        if (yb - ya < 1e-7) continue;
        const middle = (ya + yb) / 2;
        // Every stretch the slab's middle crosses, left to right.
        const met = edges
          .filter(
            ({ a, b }) =>
              Math.min(a.y, b.y) <= middle && Math.max(a.y, b.y) > middle,
          )
          .map((edge) => ({ edge, x: xOf(edge, middle) }))
          .sort((a, b) => a.x - b.x);
        let odd = false;
        let from: Edge | 0 | null = null;
        const close = (to: Edge | 1) => {
          if (from === null) return;
          const corner = (wall: Edge | 0 | 1, y: number) => {
            if (wall === 0 || wall === 1) {
              const { h, n } = onSide(wall, y);
              return { x: wall ? x1 : x0, y, h, n };
            }
            const x = Math.max(x0, Math.min(x1, xOf(wall, y)));
            return { x, y, h: 0, n: rim(wall, x, y, r, c) };
          };
          const four = [
            corner(from, ya),
            corner(to, ya),
            corner(to, yb),
            corner(from, yb),
          ];
          const ids = four.map((p) => add(p.x, p.y, p.h, p.n));
          if (four[1].x - four[0].x > 1e-7) face(ids[0], ids[1], ids[2]);
          if (four[2].x - four[3].x > 1e-7) face(ids[0], ids[2], ids[3]);
          from = null;
        };
        for (const { edge, x } of met) {
          if (x <= x0) {
            odd = !odd;
            continue;
          }
          if (x >= x1) break;
          if (odd) {
            from ??= 0;
            close(edge);
          } else from = edge;
          odd = !odd;
        }
        if (odd) {
          from ??= 0;
          close(1);
        }
      }
    }
  }
}

/** How an outline is moved in for a bevel: `core/three-d.ts`'s own. */
export type Inset = {
  by: (loops: PathXY[][], width: number) => PathXY[][];
  fits: (loops: PathXY[][], width: number) => number;
};

/**
 * `path` as a 3D object (`settings` say which), `size` the box it is in
 * (a revolve's axis is its left edge, moved by the offset: the object is
 * made round it, x 0 there).
 */
export function solidMesh(
  path: PathData,
  size: { width: number; height: number },
  settings: ThreeDSettings,
  inset: Inset,
): SolidMesh {
  const outlines = outlinesOf(path);
  const closed = outlines.filter((outline) => outline.closed);
  const to = new Builder();
  let surfaces: SolidMesh['surfaces'] = [];
  if (settings.kind === 'revolve') {
    if (outlines.length) {
      surfaces = revolved(
        to,
        outlines,
        settings,
        -size.width / 2 + settings.offset,
      );
    }
  } else if (closed.length) {
    surfaces =
      settings.kind === 'inflate'
        ? inflated(to, closed, settings)
        : extruded(
            to,
            closed,
            settings,
            (from, width) =>
              inset.by(
                from.map((outline) => outline.points),
                width,
              ),
            (from, width) =>
              inset.fits(
                from.map((outline) => outline.points),
                width,
              ),
          );
  }
  return to.done(surfaces);
}
