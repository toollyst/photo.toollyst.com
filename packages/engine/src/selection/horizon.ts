import { seededRandom } from '../render/random';
import { type DepthMap, NO_DEPTH } from './depth';

/*
 * Where a picture's horizon is, by how far things in it are: a level ground
 * seen by a camera is as near (one over its distance) as it is below the
 * horizon, so what of it is seen lies on a plane over the picture, and
 * where that plane comes to nothing is the horizon. The plane that most of
 * the lower part of the picture lies on is looked for (RANSAC); what stands
 * on the ground is nearer than it and doesn't count against it. Plain math.
 */

/** Read at no more places than this: enough to see a plane, and quick. */
const PLACES = 5000;
const TRIES = 600;
/** The ground is looked for under this, and each plane tried stands on two places under `FEET`. */
const LOWER = 0.45;
const FEET = 0.8;
/** How near the plane (of the nearest thing's nearness) a place on the ground is: and a share of its own more, near ones being told less finely. */
const NEAR = 0.02;
/** Farther than the ground by this can't be: it would be under it. */
const UNDER = 0.06;
/** A camera held level to within this, down for each across of the picture's height. */
const TILT = 0.14;
/** The least a ground nears down the picture's height, for a horizon to be told by it: a wall doesn't. */
const LEAST = 0.8;
/** The least of the lower part that lies on it. */
const SHARE = 0.12;
/** No nearer than this is sky, or as good as endless; seen from the top of this share of the picture's width. */
const ENDLESS = 0.02;
const SKY_WIDE = 0.15;
const SKY_LEAST = 0.03;

type Plane = { across: number; down: number; at: number };

/** The plane through three places, or null when they are on one line. */
function through(points: readonly (readonly number[])[]): Plane | null {
  const [[x0, y0, n0], [x1, y1, n1], [x2, y2, n2]] = points;
  const [ax, ay, an] = [x1 - x0, y1 - y0, n1 - n0];
  const [bx, by, bn] = [x2 - x0, y2 - y0, n2 - n0];
  const area = ax * by - bx * ay;
  if (Math.abs(area) < 1e-4) return null;
  const across = (an * by - bn * ay) / area;
  const down = (ax * bn - bx * an) / area;
  return { across, down, at: n0 - across * x0 - down * y0 };
}

/** The plane nearest to all of some places (least squares); null when they tell none. */
function fitted(places: readonly (readonly number[])[]): Plane | null {
  const n = places.length;
  if (n < 3) return null;
  const mean = [0, 1, 2].map(
    (k) => places.reduce((sum, place) => sum + place[k], 0) / n,
  );
  let [xx, xy, yy, xn, yn] = [0, 0, 0, 0, 0];
  for (const place of places) {
    const [x, y, near] = place.map((value, k) => value - mean[k]);
    xx += x * x;
    xy += x * y;
    yy += y * y;
    xn += x * near;
    yn += y * near;
  }
  const area = xx * yy - xy * xy;
  if (Math.abs(area) < 1e-9) return null;
  const across = (xn * yy - yn * xy) / area;
  const down = (yn * xx - xn * xy) / area;
  return { across, down, at: mean[2] - across * mean[0] - down * mean[1] };
}

/** How far down the sky goes, 0–1, or null when there is none to speak of: the horizon is no higher. */
function skyDown(near: (x: number, y: number) => number, map: DepthMap) {
  const { width, height } = map;
  const step = Math.max(1, Math.floor(width / 100));
  const ends: number[] = [];
  let columns = 0;
  for (let x = 0; x < width; x += step) {
    columns++;
    let y = 0;
    while (y < height && near(x, y) < ENDLESS) y++;
    if (y / height > SKY_LEAST) ends.push(y / height);
  }
  if (ends.length < columns * SKY_WIDE) return null;
  ends.sort((a, b) => a - b);
  return ends[Math.floor(ends.length * 0.85)];
}

/**
 * How far down a picture (0–1, past either end when it is out of it) its
 * horizon is at its middle, by its depth; null when no ground is seen in
 * it to tell by: a wall, a steep wood, a studio's sweep.
 */
export function horizonOf(map: DepthMap): number | null {
  const { width, height, data, endless = 100 } = map;
  const near = (x: number, y: number) => {
    const depth = data[y * width + x];
    return depth === NO_DEPTH ? 0 : (endless - depth) / endless;
  };
  const top = Math.floor(height * LOWER);
  const step = Math.max(
    1,
    Math.round(Math.sqrt((width * (height - top)) / PLACES)),
  );
  // Across from the middle and down, both of the picture's height, and how near.
  const places: [number, number, number][] = [];
  const feet: [number, number, number][] = [];
  let looked = 0;
  for (let y = top; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      looked++;
      const how = near(x, y);
      if (how < ENDLESS) continue;
      const down = (y + 0.5) / height;
      const place: [number, number, number] = [
        (x + 0.5 - width / 2) / height,
        down,
        how,
      ];
      places.push(place);
      if (down > FEET) feet.push(place);
    }
  }
  if (feet.length < 3) return null;

  const off = ({ across, down, at }: Plane, [x, y, how]: readonly number[]) =>
    across * x + down * y + at - how;
  const on = (plane: Plane) =>
    places.filter(
      (place) => Math.abs(off(plane, place)) < NEAR + NEAR * place[2],
    );
  const isGround = ({ across, down, at }: Plane) =>
    down >= LEAST && Math.abs(across / down) <= TILT && -at / down < 0.97;

  const random = seededRandom(1);
  const any = <T>(from: readonly T[]) =>
    from[Math.floor(random() * from.length)];
  let best: Plane | null = null;
  let most = 0;
  for (let i = 0; i < TRIES; i++) {
    const plane = through([any(feet), any(feet), any(places)]);
    if (!plane || !isGround(plane)) continue;
    let score = 0;
    for (const place of places) {
      const by = off(plane, place);
      if (Math.abs(by) < NEAR + NEAR * place[2]) score++;
      else if (by > UNDER) score--;
    }
    if (score > most) [best, most] = [plane, score];
  }
  for (let i = 0; best && i < 4; i++) best = fitted(on(best));
  if (!best || !isGround(best) || on(best).length < looked * SHARE) return null;
  // The sky is read down to where the ground is as near as `ENDLESS`: a little under the horizon.
  const sky = skyDown(near, map);
  return Math.max(
    -best.at / best.down,
    sky === null ? -Infinity : sky - ENDLESS / best.down,
  );
}
