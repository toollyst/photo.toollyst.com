import { describe, expect, it } from 'vitest';

import {
  type Gathered,
  gather,
  gathering,
  type Straightening,
} from '../../src/filters/gather';
import { KEYSTONE } from '../../src/filters/lens';
import { front, room, type Scene, sceneAt } from '../../testing';

const DEG = Math.PI / 180;
const [WIDTH, HEIGHT] = [900, 600];
const HALF = Math.hypot(WIDTH, HEIGHT) / 2;

const slider = (rotate: number, vertical: number, horizontal = 0) => ({
  turn: rotate * DEG,
  kv: (vertical / 100) * KEYSTONE,
  kh: (horizontal / 100) * KEYSTONE,
});

/** A scene as it is taken so, drawn once: several tests look at the same. */
const drawn = new Map<Scene, Map<string, ReturnType<typeof sceneAt>>>();
const photo = (scene: Scene, by: Straightening) => {
  const takes = drawn.get(scene) ?? new Map();
  drawn.set(scene, takes);
  const key = `${by.turn} ${by.kv} ${by.kh}`;
  const made =
    takes.get(key) ?? sceneAt(scene, by, { width: WIDTH, height: HEIGHT });
  takes.set(key, made);
  return made;
};

/** The most a line of the picture leans still, uprights or levels, in degrees. */
function left(made: Straightening, by: Straightening, level = false): number {
  const way = ({ turn, kv, kh }: Straightening) =>
    level
      ? { lean: -Math.tan(turn), fan: kh - kv * Math.tan(turn) }
      : { lean: Math.tan(turn), fan: kv + kh * Math.tan(turn) };
  const [a, b] = [way(made), way(by)];
  const edge = (level ? HEIGHT : WIDTH) / 2 / HALF;
  const off = [-1, 1].map((at) => {
    return Math.abs(a.lean - b.lean - (a.fan - b.fan) * at * edge);
  });
  return Math.max(...off) / DEG;
}

const found = (made: Gathered) => {
  if ('why' in made) throw new Error(`nothing found: ${made.why}`);
  return made;
};

/** Turns and vertical keystones, as the sliders say them. */
const PERSPECTIVES = [
  [3, 0],
  [-1.5, 12],
  [1, -24],
  [-2, 40],
  [0, -65],
] as const;
const AS_IS = slider(0, 0);

describe('how much the edges of a picture gather', () => {
  for (const [name, scene] of [
    ['a front', front],
    ['a room', room],
  ] as const) {
    it(`doesn't lean to a picture that stands: ${name}`, () => {
      const straight = gathering(photo(scene, AS_IS), AS_IS);
      for (const [rotate, vertical] of PERSPECTIVES) {
        const by = slider(rotate, vertical);
        const picture = photo(scene, by);
        const there = gathering(picture, by);
        // The counts are cubed: half as much is four fifths of the edges.
        // Some leave the picture where it leans much.
        expect(there / straight).toBeGreaterThan(0.45);
        expect(there / straight).toBeLessThan(1.1);
        expect(gathering(picture, AS_IS)).toBeLessThan(there / 50);
        expect(left(found(gather(picture)).upright, by)).toBeLessThan(0.2);
      }
    });
  }
});

describe('straightening by what gathers', () => {
  it('lays a front level as well, where a lean of both kinds is left none', () => {
    for (const by of [slider(-1.5, 30, 14), slider(2, -20, -25)]) {
      const { full } = found(gather(photo(front, by)));
      expect(full).not.toBeNull();
      expect(left(full as Straightening, by)).toBeLessThan(0.1);
      expect(left(full as Straightening, by, true)).toBeLessThan(0.1);
    }
  });

  it('says a front that stands does', () => {
    expect(gather(photo(front, AS_IS))).toEqual({
      upright: AS_IS,
      full: AS_IS,
    });
  });

  it('only stands up a wall that goes away sideways, taken looking up', () => {
    // Its levels meet at a place that isn't square to where its uprights do.
    const by = slider(0, -30);
    const away: Scene = (x, y) => {
      const near = 1 - 0.35 * x;
      return front((x * 0.85) / near, (y + 0.3 * x) / near);
    };
    const { upright, full } = found(gather(photo(away, by)));
    expect(left(upright, by)).toBeLessThan(0.2);
    expect(full).toBeNull();
  });

  it('counts nothing where a picture ends in clear', () => {
    const by = slider(2, 25);
    const { width, height, data } = photo(front, by);
    // Turned by 8° on a clear canvas: its edge leans, and is no wall.
    const [c, s] = [Math.cos(8 * DEG), Math.sin(8 * DEG)];
    for (let i = 0; i < data.length; i++) {
      const x = (i % width) - width / 2;
      const y = Math.floor(i / width) - height / 2;
      const inside =
        Math.abs(x * c + y * s) < 380 && Math.abs(y * c - x * s) < 230;
      if (!inside) data[i] = Number.NaN;
    }
    const { upright } = found(gather({ width, height, data }));
    expect(left(upright, by)).toBeLessThan(0.2);
  });

  it('leaves two sides that lean each its own way', () => {
    const street: Scene = (x, y) =>
      x < 0 ? front(x, y) : front(x - Math.tan(9 * DEG) * y, y);
    expect(gather(photo(street, AS_IS))).toEqual({ why: 'apart' });
  });

  it('finds nothing in leaves', () => {
    // Little ovals each lying its own way, the same ones each time.
    const cell = 0.045;
    const luck = (i: number, j: number) => {
      const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
      return n - Math.floor(n);
    };
    const leaves: Scene = (x, y) => {
      const [i, j] = [Math.round(x / cell), Math.round(y / cell)];
      const lies = luck(i, j) * Math.PI;
      const [u, v] = [x - i * cell, y - j * cell];
      const along = u * Math.cos(lies) + v * Math.sin(lies);
      const across = v * Math.cos(lies) - u * Math.sin(lies);
      const inside = (along / 0.022) ** 2 + (across / 0.009) ** 2 < 1;
      return inside ? 90 + 120 * luck(j, i) : 70;
    };
    expect(gather(photo(leaves, AS_IS))).toEqual({ why: 'none' });
    expect(
      gather({ width: 60, height: 40, data: new Uint8Array(2400) }),
    ).toEqual({ why: 'none' });
  });
});
