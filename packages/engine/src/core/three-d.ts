import type { PathData, PathXY } from './vector-path';

/*
 * Illustrator's Effect › 3D and Materials, as flat faces: an outline made a
 * plane turned in space, extruded to a depth (its front, back and sides),
 * or revolved around an axis by its left edge; turned by X, Y and Z (in
 * that order), seen in perspective (a field of view; none is flat), each
 * face lit by one light (diffuse, ambient and a highlight) toward a shade
 * color. Faces come back to front, already projected, so painting them in
 * order draws the object: the canvas, SVG and PDF all draw the same
 * polygons. Lengths are in the units of the outline (pixels around its
 * box's middle). Pure.
 */

export type ThreeDKind = 'plane' | 'extrude' | 'revolve';

export type ThreeDSettings = {
  kind: ThreeDKind;
  /** Extrude: how deep, in the outline's units. */
  depth: number;
  /** Extrude: whether the front and back are closed (caps). */
  cap: boolean;
  /** Turns about X, Y and Z, in degrees, in that order. */
  rotateX: number;
  rotateY: number;
  rotateZ: number;
  /** Field of view, 0–160 degrees; 0 is no perspective. */
  perspective: number;
  /** Revolve: how far around (degrees) and the axis's offset from the box's left edge. */
  revolve: number;
  offset: number;
  /** Where the light comes from: around the picture (0 top, clockwise) and up from it (0–90). */
  lightAngle: number;
  lightHeight: number;
  /** The light's strength, the light everywhere and a highlight's, each 0–1. */
  intensity: number;
  ambient: number;
  highlight: number;
};

/** A face as drawn: its points on the picture, its loops (a cap with holes), how lit. */
export type ThreeDFace = {
  loops: { x: number; y: number }[][];
  /** Lit 0 (all shade) to 1 (the color as it is). */
  light: number;
  /** A highlight over it, 0–1 (toward white). */
  shine: number;
};

type Vec = [number, number, number];

const cubic = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

/**
 * A path as polylines: curves in a few steps (enough to look round when
 * lit face by face), straight lines at once; closed ones without repeating
 * their first point.
 */
export function outlineLoops(
  path: PathData,
): { points: PathXY[]; closed: boolean }[] {
  return path.flatMap(({ points, closed }) => {
    if (points.length < 2) return [];
    const out: PathXY[] = [{ x: points[0].x, y: points[0].y }];
    const segments = closed ? points.length : points.length - 1;
    for (let index = 0; index < segments; index++) {
      const from = points[index];
      const to = points[(index + 1) % points.length];
      const p1 = from.out ?? from;
      const p2 = to.in ?? to;
      const curved = !!(from.out || to.in);
      const reach =
        Math.hypot(p1.x - from.x, p1.y - from.y) +
        Math.hypot(p2.x - p1.x, p2.y - p1.y) +
        Math.hypot(to.x - p2.x, to.y - p2.y);
      const steps = curved
        ? Math.min(24, Math.max(4, Math.ceil(reach / 10)))
        : 1;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        out.push({
          x: cubic(from.x, p1.x, p2.x, to.x, t),
          y: cubic(from.y, p1.y, p2.y, to.y, t),
        });
      }
    }
    if (closed) out.pop();
    const kept = out.filter(
      (point, i) =>
        i === 0 ||
        Math.hypot(point.x - out[i - 1].x, point.y - out[i - 1].y) > 1e-6,
    );
    return kept.length > 1 ? [{ points: kept, closed }] : [];
  });
}

const RAD = Math.PI / 180;

/** Rotation by X, then Y, then Z (degrees), as a function on points. */
function rotation(x: number, y: number, z: number) {
  const [cx, sx] = [Math.cos(x * RAD), Math.sin(x * RAD)];
  const [cy, sy] = [Math.cos(y * RAD), Math.sin(y * RAD)];
  const [cz, sz] = [Math.cos(z * RAD), Math.sin(z * RAD)];
  return ([px, py, pz]: Vec): Vec => {
    // X: y and z turn.
    const y1 = py * cx - pz * sx;
    const z1 = py * sx + pz * cx;
    // Y: x and z turn.
    const x2 = px * cy + z1 * sy;
    const z2 = -px * sy + z1 * cy;
    // Z: x and y turn.
    return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
  };
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec): Vec => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};

/** A polygon's normal (Newell's), unit; zero for a degenerate one. */
function normalOf(points: Vec[]): Vec {
  const n: Vec = [0, 0, 0];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return Math.hypot(...n) < 1e-12 ? [0, 0, 0] : unit(n);
}

/**
 * The faces of `path` (closed outlines fill; a revolve takes open ones too)
 * in 3D as `settings` say, `size` the box they are in (the axis of a
 * revolve is its left edge), back to front.
 */
export function threeDFaces(
  path: PathData,
  size: { width: number; height: number },
  settings: ThreeDSettings,
): ThreeDFace[] {
  const loops = outlineLoops(path);
  // Each face: its loops (a cap has its holes).
  const solids: Vec[][][] = [];
  // A cap's side (+1 front, −1 back) by its face; sides have none.
  const caps = new Map<Vec[][], 1 | -1>();
  if (settings.kind === 'revolve') {
    const axis = -size.width / 2 + settings.offset;
    const sweep = Math.max(1, Math.min(360, settings.revolve));
    const steps = Math.max(3, Math.round((sweep / 360) * 48));
    for (const { points, closed } of loops) {
      const profile = closed ? [...points, points[0]] : points;
      const rings = Array.from({ length: steps + 1 }, (_, s) => {
        const angle = (s / steps) * sweep * RAD;
        return profile.map((p): Vec => {
          const r = p.x - axis;
          return [axis + r * Math.cos(angle), p.y, r * Math.sin(angle)];
        });
      });
      const quads: Vec[][] = [];
      for (let s = 0; s < steps; s++) {
        for (let i = 0; i + 1 < profile.length; i++) {
          quads.push([
            rings[s][i],
            rings[s][i + 1],
            rings[s + 1][i + 1],
            rings[s + 1][i],
          ]);
        }
      }
      solids.push(...quads.map((quad) => [quad]));
    }
  } else {
    const closed = loops.filter((loop) => loop.closed);
    const half = settings.kind === 'extrude' ? settings.depth / 2 : 0;
    const at = (z: number) =>
      closed.map(({ points }) => points.map((p): Vec => [p.x, p.y, z]));
    if (settings.kind === 'plane' || settings.cap) {
      const front = at(half);
      solids.push(front);
      if (settings.kind === 'extrude') {
        const back = at(-half);
        solids.push(back);
        caps.set(front, 1).set(back, -1);
      }
    }
    if (settings.kind === 'extrude' && half > 0) {
      for (const { points } of closed) {
        const sides: Vec[][][] = [];
        for (let i = 0; i < points.length; i++) {
          const a = points[i];
          const b = points[(i + 1) % points.length];
          sides.push([
            [
              [a.x, a.y, half],
              [b.x, b.y, half],
              [b.x, b.y, -half],
              [a.x, a.y, -half],
            ],
          ]);
        }
        solids.push(...sides);
      }
    }
  }

  const turn = rotation(settings.rotateX, settings.rotateY, settings.rotateZ);
  const reach = Math.max(size.width, size.height, settings.depth, 1);
  const fov = Math.min(160, Math.max(0, settings.perspective));
  // The eye's distance: the box fills the field of view across.
  const eye = fov > 0 ? reach / 2 / Math.tan((fov * RAD) / 2) + reach / 2 : 0;
  const project = ([x, y, z]: Vec) => {
    const scale = eye ? eye / Math.max(eye - z, 1e-3) : 1;
    return { x: x * scale, y: y * scale };
  };
  const toLight = unit([
    Math.sin(settings.lightAngle * RAD) * Math.cos(settings.lightHeight * RAD),
    -Math.cos(settings.lightAngle * RAD) * Math.cos(settings.lightHeight * RAD),
    Math.sin(settings.lightHeight * RAD),
  ]);
  const half = unit([toLight[0], toLight[1], toLight[2] + 1]);

  // Whether a cap faces the eye: the whole solid lies behind the plane of
  // the one that does, so it is drawn over everything; the other, under.
  const facesEye = (side: 1 | -1) => {
    const normal = turn([0, 0, side]);
    const [x, y, z] = turn([0, 0, (side * settings.depth) / 2]);
    const toEye: Vec = eye ? [-x, -y, eye - z] : [0, 0, 1];
    return dot(normal, toEye) > 0;
  };
  const faces: (ThreeDFace & { depth: number })[] = [];
  for (const solid of solids) {
    const turned = solid.map((loop) => loop.map(turn));
    const all = turned.flat();
    if (all.length < 3) continue;
    let normal = normalOf(turned[0]);
    // Lit on the side seen.
    if (normal[2] < 0) normal = [-normal[0], -normal[1], -normal[2]];
    const diffuse = Math.max(0, dot(normal, toLight));
    const light = Math.min(
      1,
      settings.ambient + (1 - settings.ambient) * settings.intensity * diffuse,
    );
    const shine =
      settings.highlight * Math.max(0, dot(normal, half)) ** 24 * diffuse;
    const side = caps.get(solid);
    const depth =
      side === undefined
        ? all.reduce((sum, point) => sum + point[2], 0) / all.length
        : facesEye(side)
          ? Number.POSITIVE_INFINITY
          : Number.NEGATIVE_INFINITY;
    faces.push({
      loops: turned.map((loop) => loop.map(project)),
      light,
      shine: Math.min(1, shine),
      depth,
    });
  }
  // Farthest first: a painter's order (caps first or last, as they face).
  faces.sort((a, b) => (a.depth === b.depth ? 0 : a.depth - b.depth));
  return faces.map(({ depth: _, ...face }) => face);
}

/** A face's color: `color` lit toward `shade`, a highlight toward white. */
export function litColor(
  color: readonly number[],
  shade: readonly number[],
  face: Pick<ThreeDFace, 'light' | 'shine'>,
): [number, number, number] {
  const lit = [0, 1, 2].map(
    (c) => shade[c] + (color[c] - shade[c]) * face.light,
  );
  return lit.map((value) => Math.round(value + (255 - value) * face.shine)) as [
    number,
    number,
    number,
  ];
}
