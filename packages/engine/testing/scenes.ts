/*
 * What is built, drawn as a camera held at a lean takes it, so how straight
 * a photo comes out can be measured (docs/build/items/S-27.md).
 */

/** How light it is at a place, in half diagonals from the middle. */
export type Scene = (x: number, y: number) => number;

/** `x` in stripes of `every`, from the middle of one. */
const inStripe = (x: number, every: number) =>
  Math.abs(x - Math.round(x / every) * every);

/** A front of windows, sky over it and the street under it. */
export const front: Scene = (x, y) => {
  if (y < -0.38) return 215;
  if (y > 0.42) return 105;
  if (Math.abs(x) > 0.78) return 190;
  const across = inStripe(x, 0.13);
  const down = inStripe(y, 0.17);
  if (across < 0.035 && down < 0.055) return 60;
  return across < 0.042 && down < 0.062 ? 235 : 165;
};

/** A room: a wall at its end, one on each side with a door, floor and ceiling. */
export const room: Scene = (x, y) => {
  const [ax, ay] = [Math.abs(x) / 0.34, Math.abs(y) / 0.2];
  if (ax < 1 && ay < 1) {
    // A picture on the end wall.
    if (Math.abs(x - 0.05) < 0.1 && Math.abs(y + 0.03) < 0.07) return 90;
    return 200;
  }
  if (ax >= ay) {
    // Along a wall, `ax` times as near as its end.
    const far = 1 / ax;
    const door = far > 0.55 && far < 0.72 && y / ax > -0.11;
    return door ? 80 : x < 0 ? 170 : 150;
  }
  return y < 0 ? 225 : 120;
};

/** Looks a pixel, across and down: fewer, and edges fall on the same few places in it. */
const LOOKS = 4;

/** The photo of a scene that a turn (in radians) and keystones make straight. */
export function sceneAt(
  scene: Scene,
  { turn, kv, kh }: { turn: number; kv: number; kh: number },
  { width, height }: { width: number; height: number },
): { width: number; height: number; data: Float32Array<ArrayBuffer> } {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const half = Math.hypot(width, height) / 2;
  const data = new Float32Array(width * height);
  const at = (k: number, size: number) => ((k + 0.5) / LOOKS - size / 2) / half;
  for (let j = 0; j < height * LOOKS; j++) {
    const y = at(j, height);
    const row = Math.floor(j / LOOKS) * width;
    for (let i = 0; i < width * LOOKS; i++) {
      const x = at(i, width);
      const near = 1 - kv * y - kh * x;
      const [u, v] = [x / near, y / near];
      data[row + Math.floor(i / LOOKS)] +=
        scene(u * c - v * s, u * s + v * c) / LOOKS ** 2;
    }
  }
  return { width, height, data };
}
