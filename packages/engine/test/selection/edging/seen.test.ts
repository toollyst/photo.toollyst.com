import { describe, expect, it } from 'vitest';
import { type EdgeView, halved } from '../../../src/selection/edge';
import type { EdgeStroke } from '../../../src/selection/edging/brushes';
import {
  type EdgeSettings,
  EdgeWork,
  softened,
} from '../../../src/selection/edging/edged';
import { clothAt } from '../../../src/selection/edging/fringe';
import { PixelBlocks } from '../../../src/selection/edging/pixels';
import { finish } from '../../../src/selection/edging/plane';
import { SeenEdge } from '../../../src/selection/edging/seen';
import {
  type EdgeLook,
  pictureFor,
  pictureWillDo,
  type SeenAt,
  seenAt,
  seenOver,
} from '../../../src/selection/edging/seen-at';
import { shrunk } from '../../../src/selection/edging/shrink';
import {
  insideSeen,
  paintSeen,
  seenPart,
  seenWhole,
} from '../../../src/selection/edging/views';
import { Edging } from '../../../src/selection-worker/edging';
import { HAIR, hair, hairAlpha, inCells, readerOf } from './scenes';

const { width: W, height: H } = HAIR;
const SIZE = { width: W, height: H };
const scene = hair('dark');
const first = new Uint8Array(inCells(hairAlpha(), W, H));

const STROKE: EdgeStroke = {
  brush: 'find',
  size: 8,
  points: [0.35, 0.3, 0.45, 0.22, 0.55, 0.22, 0.65, 0.3],
};
const PLAIN: EdgeSettings = {
  specks: 0,
  even: 0,
  radius: 0,
  contrast: 0,
  move: 0,
  strokes: [],
};

/** The whole, as the render worker makes it. */
function whole({ feather, invert, ...settings }: EdgeLook) {
  const work = new EdgeWork(
    SIZE,
    first,
    new PixelBlocks(SIZE, readerOf(scene)),
  );
  const data = finish(work.refined(settings));
  const part = { data, x: 0, y: 0, ...SIZE, of: SIZE };
  return { work, data: finish(softened(part, feather, invert)) };
}

/** A part of the picture as the window would hand it over: its own pixels, or their means. */
function picture({ of, box }: SeenAt) {
  const data = new Uint8Array(box.width * box.height * 4);
  const channel = new Uint8Array(W * H);
  for (let c = 0; c < 4; c++) {
    for (let p = 0; p < channel.length; p++) {
      channel[p] = scene.pixels[p * 4 + c];
    }
    const small = shrunk(channel, SIZE, of);
    for (let y = 0; y < box.height; y++) {
      for (let x = 0; x < box.width; x++) {
        data[(y * box.width + x) * 4 + c] =
          small[(y + box.y) * of.width + x + box.x];
      }
    }
  }
  return { of, box, data };
}

const viewOf = (scale: number, x: number, y: number): EdgeView => ({
  width: 500,
  height: 320,
  left: -x * scale,
  top: -y * scale,
  scaleX: scale,
  scaleY: scale,
  line: 2,
});

function seen(
  look: EdgeLook,
  view: EdgeView,
  edge = new SeenEdge(SIZE, first, { x: 0, y: 0 }),
) {
  const at = seenAt(SIZE, view, look.feather);
  const need = pictureFor(SIZE, at, look);
  if (need) edge.looksAt(picture(need));
  return { edge, at, part: edge.mask(at, look) };
}

const most = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let by = 0;
  for (let i = 0; i < a.length; i++) by = Math.max(by, Math.abs(a[i] - b[i]));
  return by;
};

describe('an edge as a hand refines it', () => {
  const looks: [string, Partial<EdgeLook>][] = [
    ['softened', { feather: 9 }],
    ['moved out and softened', { move: 6.5, feather: 4 }],
    ['found again', { radius: 21 }],
    [
      'evened, found, firmer, moved in, inverted',
      { even: 7, radius: 14, contrast: 30, move: -3, invert: true },
    ],
    ['with a stroke, its specks gone', { specks: 9, strokes: [STROKE] }],
    ['very soft', { feather: 300 }],
  ];
  it.each(looks)(
    'at the photo’s own size is as the whole will be: %s',
    (_, own) => {
      const look = { ...PLAIN, feather: 0, invert: false, ...own };
      const view = viewOf(1, 330, 120);
      const { part } = seen(look, view);
      const now = seenPart(part, SIZE, view).data;
      expect(
        most(now, seenWhole(whole(look).data, SIZE, view).data),
      ).toBeLessThanOrEqual(2);
    },
  );

  it.each<[string, Partial<EdgeLook>]>([
    ['found again', { radius: 30 }],
    ['evened, found again and softened', { even: 12, radius: 30, feather: 6 }],
    ['moved', { move: 5 }],
  ])(
    'smaller, its edge is within a pixel of the screen of the whole’s: %s',
    (_, own) => {
      const look = { ...PLAIN, feather: 0, invert: false, ...own };
      const view = viewOf(0.4, 0, 0);
      const now = insideSeen(seenPart(seen(look, view).part, SIZE, view));
      const then = insideSeen(seenWhole(whole(look).data, SIZE, view));
      const { width, height } = view;
      let [off, edge] = [0, 0];
      for (let y = 2; y < height - 2; y++) {
        for (let x = 2; x < width - 2; x++) {
          const p = y * width + x;
          const inside = then[p] >= 128;
          // Within a pixel of it, it is both in and out.
          let turns = false;
          for (let j = -1; j <= 1; j++) {
            for (let i = -1; i <= 1; i++) {
              if (then[p + j * width + i] >= 128 !== inside) turns = true;
            }
          }
          if (turns) edge++;
          else if (now[p] >= 128 !== inside) off++;
        }
      }
      // Hairs a pixel thin come and go; its edge does not.
      expect(off / edge).toBeLessThan(0.01);
    },
  );

  it('strokes the whole has are laid as it found them, at any size', () => {
    const look = { ...PLAIN, feather: 0, invert: false, strokes: [STROKE] };
    const { work, data } = whole(look);
    const edge = new SeenEdge(SIZE, first, { x: 0, y: 0 });
    edge.paints(work.painted ?? new Map());
    for (const view of [viewOf(1, 300, 90), viewOf(0.35, 0, 0)]) {
      const { part } = seen({ ...look, strokes: [] }, view, edge);
      const now = seenPart(part, SIZE, view).data;
      const then = seenWhole(data, SIZE, view).data;
      let sum = 0;
      for (let p = 0; p < now.length; p++) sum += Math.abs(now[p] - then[p]);
      expect(sum / now.length).toBeLessThan(0.6);
      if (view.scaleX === 1) expect(most(now, then)).toBe(0);
    }
  });

  it('a stroke that goes on is worked out from what was there before it', () => {
    const view = viewOf(0.5, 0, 0);
    const look = { ...PLAIN, feather: 0, invert: false };
    const edge = seen({ ...look, strokes: [STROKE] }, view).edge;
    const add = (long: number): EdgeStroke => ({
      brush: 'add',
      size: 5,
      points: [0.1, 0.1, 0.1 + long, 0.1],
    });
    const before = seen({ ...look, strokes: [STROKE, add(0.1)] }, view, edge);
    const after = seen({ ...look, strokes: [STROKE, add(0.2)] }, view, edge);
    const fresh = seen({ ...look, strokes: [STROKE, add(0.2)] }, view);
    expect(after.part.data).toEqual(fresh.part.data);
    expect(before.part.data).not.toEqual(after.part.data);
  });

  it('asks for the picture once for a drag of its radius, of how far it moves and how soft it goes, and for none when it looks at none', () => {
    const view = viewOf(1, 330, 120);
    const look = { ...PLAIN, radius: 5, feather: 0, invert: false };
    const at = seenAt(SIZE, view, 0);
    const have = pictureFor(SIZE, at, look, 100);
    expect(
      pictureWillDo(have, pictureFor(SIZE, at, { ...look, radius: 90 })),
    ).toBe(true);
    // On a photo with much more of it than shows.
    const size = { width: 6000, height: 4000 };
    const needed = (own: Partial<EdgeLook>) =>
      pictureFor(size, seenAt(size, viewOf(1, 2500, 1500), own.feather ?? 0), {
        ...look,
        ...own,
      });
    for (const own of [{ move: -90 }, { move: 90 }, { feather: 38 }]) {
      expect(pictureWillDo(needed({}), needed(own))).toBe(true);
    }
    expect(pictureWillDo(null, pictureFor(SIZE, at, look))).toBe(false);
    expect(pictureFor(SIZE, at, { ...look, radius: 0 }, 100)).toBeNull();
  });
});

describe('a mask in a view', () => {
  it('is the mean of what is under each of its pixels', () => {
    const view = {
      ...viewOf(0.25, 0, 0),
      left: 3.5,
      top: 2.25,
      width: 310,
      height: 232,
    };
    const { data, across, down } = seenWhole(first, SIZE, view);
    expect(across[2]).toBe(0);
    expect(across[3]).toBeCloseTo(0.5, 5);
    expect(down[2]).toBeCloseTo(0.75, 5);
    for (const [x, y] of [
      [120, 90],
      [150, 150],
      [200, 60],
      [97, 131],
    ]) {
      let [sum, all] = [0, 0];
      const [x0, y0] = [(x - 3.5) * 4, (y - 2.25) * 4];
      for (let py = Math.floor(y0); py < y0 + 4; py++) {
        for (let px = Math.floor(x0); px < x0 + 4; px++) {
          const share =
            (Math.min(px + 1, x0 + 4) - Math.max(px, x0)) *
            (Math.min(py + 1, y0 + 4) - Math.max(py, y0));
          sum += first[py * W + px] * share;
          all += share;
        }
      }
      expect(
        Math.abs(data[y * view.width + x] - sum / all),
      ).toBeLessThanOrEqual(0.51);
    }
  });

  it('is painted black, white, covered or as it is, past the picture as its edge is', () => {
    const view = { ...viewOf(1, 0, 0), left: 1, top: 0, width: 4, height: 1 };
    const mask = Uint8Array.of(0, 128);
    const size = { width: 2, height: 1 };
    const now = seenWhole(mask, size, view);
    expect([...now.across]).toEqual([0, 1, 1, 0]);
    const painted = (as: Parameters<typeof paintSeen>[1]) => {
      const paint = [...paintSeen(now, as, [200, 10, 20])];
      expect(paint.slice(0, 4)).toEqual(paint.slice(4, 8));
      expect(paint.slice(12)).toEqual(paint.slice(8, 12));
      return paint.slice(4, 12);
    };
    expect(painted('black')).toEqual([0, 0, 0, 255, 0, 0, 0, 127]);
    expect(painted('white')).toEqual([255, 255, 255, 255, 255, 255, 255, 127]);
    expect(painted('cover')).toEqual([200, 10, 20, 128, 200, 10, 20, 64]);
    expect(painted('mask')).toEqual([0, 0, 0, 255, 128, 128, 128, 255]);
  });

  it.each([
    ['fitted', 0.7371],
    ['at 100%', 1],
    ['larger', 2.625],
  ])(
    'leaves none of the photo bare along its edge, wherever that falls between the view’s pixels: %s',
    (_, scale) => {
      const size = { width: 60, height: 40 };
      const pixels = size.width * size.height;
      // Nothing selected, all of it is black; all of it selected, none is.
      for (const [off, value] of [0, 0.06, 0.31, 0.5, 0.94].flatMap((off) =>
        [0, 255].map((value) => [off, value]),
      )) {
        const first = new Uint8Array(pixels).fill(value);
        const view: EdgeView = {
          width: Math.ceil(size.width * scale) + 9,
          height: Math.ceil(size.height * scale) + 9,
          left: 4 + off,
          top: 4 + off,
          scaleX: scale,
          scaleY: scale,
          line: 4,
        };
        const edging = new Edging();
        const at = { x: 0, y: 0 };
        const [tiles, names] = [new Map(), new Map()];
        const all = { tiles, names, laid: 0, at, ...size };
        edging.keep(1, { name: 'one', first, ...all });
        edging.whole(1, first);
        const look = { ...PLAIN, feather: 0, invert: false };
        // Roughly too, as a hand has it while a value is dragged.
        for (const shown of [
          { kind: 'whole' },
          { kind: 'look', look, times: 0 },
          { kind: 'look', look, times: 1 },
          { kind: 'look', look, times: 2 },
        ] as const) {
          const seen = shown.kind === 'look' ? halved(view, shown.times) : view;
          const paint = finish(
            edging.paint(1, { shown, view: seen, as: 'black' }, [0, 0, 0]),
          );
          if (!paint) throw new Error('nothing painted');
          let wrong = 0;
          for (let o = 3; o < paint.length; o += 4) {
            if (paint[o] !== 255 - value) wrong++;
          }
          expect(wrong, `${off} ${value} ${JSON.stringify(shown)}`).toBe(0);
        }
      }
    },
  );

  it('its colors changed, it is worked out in the picture handed over for the view, whatever the view’s size', () => {
    const look = {
      ...PLAIN,
      feather: 0,
      invert: false,
      radius: 20,
      strokes: [STROKE],
    };
    for (let width = 300; width < 340; width += 3) {
      const edging = new Edging();
      edging.keep(1, {
        name: 'one',
        first,
        tiles: new Map(),
        names: new Map(),
        laid: 0,
        at: { x: 0, y: 0 },
        ...SIZE,
      });
      const height = Math.round((width * H) / W);
      const fitted = {
        width,
        height,
        left: 0,
        top: 0,
        scaleX: width / W,
        scaleY: height / H,
        line: 2,
      };
      const view = halved(fitted, 2);
      const cloth = clothAt(SIZE, view);
      const need = pictureFor(
        SIZE,
        seenOver(seenAt(SIZE, view, 0), cloth),
        look,
      );
      if (need) edging.looksAt(1, picture(need), 2);
      edging.shows(1, picture(cloth), 2);
      const paint = finish(
        edging.paint(
          1,
          {
            shown: { kind: 'look', look, times: 2 },
            view,
            as: 'white',
            fringe: 80,
          },
          [0, 0, 0],
        ),
      );
      expect(paint).toHaveLength(view.width * view.height * 4);
    }
  });

  it('kept anew on a mask of another name, it has the pictures it was handed', () => {
    const look = { ...PLAIN, feather: 0, invert: false, radius: 20 };
    const view = viewOf(1, 330, 120);
    const edging = new Edging();
    const keep = (name: string) =>
      edging.keep(1, {
        name,
        first,
        tiles: new Map(),
        names: new Map(),
        laid: 0,
        at: { x: 0, y: 0 },
        ...SIZE,
      });
    const paint = () =>
      finish(
        edging.paint(
          1,
          { shown: { kind: 'look', look }, view, as: 'white', fringe: 0 },
          [0, 0, 0],
        ),
      );
    keep('drawn by one worker');
    const need = pictureFor(SIZE, seenAt(SIZE, view, 0), look);
    if (need) edging.looksAt(1, picture(need));
    const before = paint();
    keep('and by another');
    expect(paint()).toEqual(before);
  });

  it('in larger pixels while a hand moves, it is as it shows again once it rests', () => {
    const look = {
      ...PLAIN,
      feather: 0,
      invert: false,
      even: 4,
      radius: 20,
      strokes: [STROKE],
    };
    const own = { ...viewOf(1, 330, 120), width: 499 };
    const looksAt = () => {
      const edging = new Edging();
      edging.keep(1, {
        name: 'one',
        first,
        tiles: new Map(),
        names: new Map(),
        laid: 0,
        at: { x: 0, y: 0 },
        ...SIZE,
      });
      return (times: number) => {
        const view = times ? halved(own) : own;
        const need = pictureFor(SIZE, seenAt(SIZE, view, 0), look);
        if (need) edging.looksAt(1, picture(need), times);
        edging.shows(1, picture(clothAt(SIZE, view)), times);
        return finish(
          edging.paint(
            1,
            {
              shown: { kind: 'look', look, times },
              view,
              as: 'white',
              fringe: 80,
            },
            [0, 0, 0],
          ),
        ) as Uint8ClampedArray;
      };
    };
    const looks = looksAt();
    const rough = looks(1);
    const rested = looks(0);
    expect(rested).toEqual(looksAt()(0));
    const { width, height } = halved(own);
    expect([width, height]).toEqual([250, 160]);
    // In the same place, as much of its hairs: seen in squares.
    const by = 10;
    let off = 0;
    for (let top = 0; top < height; top += by) {
      for (let left = 0; left < width; left += by) {
        let sum = 0;
        for (let y = top; y < top + by; y++) {
          for (let x = left; x < left + by; x++) {
            sum += rough[(y * width + x) * 4 + 3];
            for (const p of [0, 1, own.width, own.width + 1]) {
              const at = y * 2 * own.width + Math.min(x * 2, own.width - 2) + p;
              sum -= rested[at * 4 + 3] / 4;
            }
          }
        }
        off += Math.abs(sum) / (width * height);
      }
    }
    expect(off).toBeLessThan(0.03 * 255);
  });
});
