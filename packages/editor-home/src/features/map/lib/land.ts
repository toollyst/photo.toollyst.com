/// <reference path="./world-atlas.d.ts" />

import { worldOf } from '@photo/doc';

/*
 * The world's land, from the app itself (Natural Earth's 1:50m, public
 * domain, as `world-atlas` packs it in TopoJSON): where a photo is, with
 * nothing asked of the network. Coarse: it fades as the map goes nearer than
 * its shores are true.
 */

/**
 * One land on the world's square, the seas in it left out, and what it
 * reaches: drawn with every bend, or, seen from far off, without those too small to
 * be seen (`ROUGH`).
 */
export type Shore = {
  /** From the finest to the roughest. */
  drawn: Path2D[];
  west: number;
  east: number;
  north: number;
  south: number;
};

/** The least apart two points are, of the world's width: with each, nearer than how much zoom it is for. */
export const ROUGH = [
  { apart: 0, from: 5 },
  { apart: 1 / (512 * 2 ** 5), from: 3 },
  { apart: 1 / (512 * 2 ** 3), from: Number.NEGATIVE_INFINITY },
];

type Topology = {
  transform: { scale: [number, number]; translate: [number, number] };
  arcs: number[][][];
  objects: { land: { geometries: { arcs: number[][][] }[] } };
};

type Points = { x: number; y: number }[];

/** A land's shore and those of the seas in it. */
function shoreOf(rings: readonly Points[]): Shore {
  const drawn = ROUGH.map(({ apart }) => {
    const path = new Path2D();
    for (const ring of rings) {
      let last: Points[number] | null = null;
      for (const at of ring) {
        if (!last) path.moveTo(at.x, at.y);
        else if (Math.hypot(at.x - last.x, at.y - last.y) < apart) continue;
        else path.lineTo(at.x, at.y);
        last = at;
      }
      path.closePath();
    }
    return path;
  });
  const xs = rings.flatMap((ring) => ring.map(({ x }) => x));
  const ys = rings.flatMap((ring) => ring.map(({ y }) => y));
  const least = (all: number[]) => all.reduce((a, b) => Math.min(a, b));
  const most = (all: number[]) => all.reduce((a, b) => Math.max(a, b));
  return {
    drawn,
    west: least(xs),
    east: most(xs),
    north: least(ys),
    south: most(ys),
  };
}

/** The shores of a TopoJSON file's land. */
export function shoresOf(topology: Topology): Shore[] {
  const { scale, translate } = topology.transform;
  const arcs = topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return worldOf({
        longitude: x * scale[0] + translate[0],
        latitude: y * scale[1] + translate[1],
      });
    });
  });
  const shores: Shore[] = [];
  for (const { arcs: polygons } of topology.objects.land.geometries) {
    for (const polygon of polygons) {
      const rings = polygon.map((ring) => {
        const all = (ring as unknown as number[]).flatMap((at, i) => {
          const arc = at < 0 ? [...arcs[~at]].reverse() : arcs[at];
          // Each begins where the one before ends.
          return i ? arc.slice(1) : arc;
        });
        // Over the date line it goes on, not back round the world.
        const wests = [0];
        for (let i = 1; i < all.length; i++) {
          const step = all[i].x - all[i - 1].x;
          wests.push(
            wests[i - 1] - (Math.abs(step) > 0.5 ? Math.sign(step) : 0),
          );
        }
        // From where most of it is, whichever way round it was drawn.
        const least = Math.min(...wests);
        const shore = all.map(({ x, y }, i) => ({
          x: x + wests[i] - least,
          y,
        }));
        // One that comes back a world away goes round the pole: Antarctica.
        const [first] = shore;
        const last = shore[shore.length - 1];
        if (Math.abs(last.x - first.x) > 0.5) {
          shore.push({ x: last.x, y: 1 }, { x: first.x, y: 1 });
        }
        return shore;
      });
      shores.push(shoreOf(rings));
    }
  }
  return shores;
}

let land: Promise<Shore[]> | null = null;

/** The land, read once. */
export function loadLand(): Promise<Shore[]> {
  land ??= import('world-atlas/land-50m.json').then(({ default: topology }) =>
    shoresOf(topology),
  );
  // Asked again when it didn't come.
  land.catch(() => {
    land = null;
  });
  return land;
}
