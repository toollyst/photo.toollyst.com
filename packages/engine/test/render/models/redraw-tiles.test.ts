import { describe, expect, it } from 'vitest';
import {
  pixelSink,
  runTiles,
  type Tile,
  tilesOf,
} from '../../../src/core/pixels/tiles';
import { layTile } from '../../../src/render/models/redraw/redrawing';
import {
  nextTile,
  TilePace,
  type Wanted,
} from '../../../src/render/models/redraw/tile-order';
import { seededRandom } from '../../../src/render/random';

/** Every tile of the asks in the order they go to the model; `then` changes what is wanted after so many. */
function order(
  asks: Omit<Wanted<string>, 'has'>[],
  then: (sent: number) => void = () => {},
) {
  const gone = new Map(asks.map(({ picture }) => [picture, new Set<number>()]));
  const out: string[] = [];
  for (;;) {
    then(out.length);
    const next = nextTile(
      asks.map((each) => ({
        ...each,
        has: (index: number) => !!gone.get(each.picture)?.has(index),
      })),
    );
    if (!next) return out;
    gone.get(next.picture)?.add(next.index);
    out.push(`${next.picture}${next.index}`);
  }
}

const photo = tilesOf(1952, 1472, 512, 32);
const copy = tilesOf(700, 460, 512, 32);
const box = ({ x, y }: Tile) => ({
  x: x + 100,
  y: y + 100,
  width: 9,
  height: 9,
});

describe('which tile the noise model gets next', () => {
  it('is what the screen shows in its own pixels, then the copy, then the rest', () => {
    const asks = [
      { picture: 'photo', tiles: photo, seen: box(photo[7]), copy: false },
      { picture: 'copy', tiles: copy, seen: null, copy: true },
    ];
    const got = order(asks);
    expect(got.slice(0, 3)).toEqual(['photo7', 'copy0', 'copy1']);
    expect(got).toHaveLength(photo.length + copy.length);
    expect(new Set(got).size).toBe(got.length);
    // Shown smaller: the copy first.
    expect(order(asks.map((each) => ({ ...each, seen: null })))[0]).toBe(
      'copy0',
    );
  });

  it('follows the screen as it moves', () => {
    const ask = {
      picture: 'photo',
      tiles: photo,
      seen: box(photo[0]),
      copy: false,
    };
    const got = order([ask], (sent) => {
      if (sent === 3) ask.seen = box(photo[11]);
    });
    expect(got.slice(0, 5)).toEqual([
      'photo0',
      'photo1',
      'photo2',
      'photo11',
      'photo3',
    ]);
  });
});

describe('how long is left', () => {
  it('is told from the tiles after the first, however they were sent', () => {
    const pace = new TilePace();
    pace.opened();
    // The first takes the model's opening with it.
    pace.landed(0, 9000);
    expect(pace.left(10)).toBeUndefined();
    // Sent while the one before was at the model: it took since that came.
    pace.landed(100, 13_000);
    expect(pace.left(10)).toBeCloseTo(40);
    pace.landed(9000, 15_000);
    expect(pace.left(10)).toBeCloseTo(30);
    // Asked again after a rest: the rest isn't counted.
    pace.landed(60_000, 63_000);
    expect(pace.left(1)).toBeCloseTo(3);
  });
});

describe('the tiles that are there', () => {
  it('laid in their order are the picture the model’s run makes, whichever came first, cut anywhere', async () => {
    const [width, height] = [230, 170];
    const plan = { tile: 100, overlap: 20, scale: 1, factor: 1 };
    const next = seededRandom(4);
    const picture = {
      width,
      height,
      data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) =>
        i % 4 === 3 ? 255 : next() * 255,
      ),
    };
    // Each tile moved by its own, so where tiles meet shows.
    const drawn: Uint8ClampedArray[] = [];
    const sink = pixelSink(width, height);
    await runTiles(
      picture,
      plan,
      async (planes, w, h) => {
        const by = (drawn.length % 5) / 40;
        const out = planes.map((v) => v * 0.8 + by);
        const bytes = new Uint8ClampedArray(w * h * 3);
        for (let p = 0; p < w * h; p++) {
          for (let c = 0; c < 3; c++)
            bytes[p * 3 + c] = out[c * w * h + p] * 255;
        }
        drawn.push(bytes);
        return out;
      },
      sink,
    );
    const tiles = tilesOf(width, height, plan.tile, plan.overlap);
    for (const at of [
      { x: 0, y: 0, width, height },
      { x: 61, y: 33, width: 90, height: 100 },
    ]) {
      const got = new Uint8ClampedArray(at.width * at.height * 3);
      for (const [index, tile] of tiles.entries()) {
        layTile(got, at, drawn[index], tile);
      }
      let apart = 0;
      for (let y = 0; y < at.height; y++) {
        for (let x = 0; x < at.width; x++) {
          for (let c = 0; c < 3; c++) {
            const want =
              sink.pixels.data[((at.y + y) * width + at.x + x) * 4 + c];
            apart = Math.max(
              apart,
              Math.abs(got[(y * at.width + x) * 3 + c] - want),
            );
          }
        }
      }
      expect(apart).toBe(0);
    }
  });
});
