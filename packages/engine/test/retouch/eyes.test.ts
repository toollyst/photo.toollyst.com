import { describe, expect, it } from 'vitest';

import {
  eyeCircle,
  eyeMark,
  fixEyes,
  pupilAt,
  pupilIn,
} from '../../src/retouch/eyes';

type Rgb = readonly [number, number, number];
type Eye = { x: number; y: number; r: number; pupil: Rgb; iris: Rgb };

const WIDTH = 300;
const HEIGHT = 200;

/** Skin of a color with grain, eyes on it as a camera has them: white, iris, a pupil of a flash's red with a glint, each edge two px soft. */
function face(skin: Rgb, eyes: readonly Eye[]) {
  const data = new Float32Array(WIDTH * HEIGHT * 4);
  let seed = 7;
  const mix = (a: Rgb, b: Rgb, t: number): Rgb =>
    [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * t) as unknown as Rgb;
  const within = (d: number, r: number) =>
    Math.min(1, Math.max(0, r - d + 1) / 2);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const n = ((seed % 1000) / 1000 - 0.5) * 8;
      let is = skin;
      for (const eye of eyes) {
        const d = Math.hypot(x + 0.5 - eye.x, y + 0.5 - eye.y);
        const lid = Math.hypot((x + 0.5 - eye.x) / 2.1, y + 0.5 - eye.y);
        is = mix(is, [225, 215, 210], within(lid, eye.r * 2.1));
        is = mix(is, eye.iris, within(d, eye.r * 2));
        is = mix(is, eye.pupil, within(d, eye.r));
        const glint = Math.hypot(x - eye.x + eye.r / 3, y - eye.y + eye.r / 3);
        is = mix(is, [252, 252, 252], within(glint, eye.r / 4));
      }
      // Lips: as red as a pale pupil, and long.
      if (Math.hypot((x - 150) / 5, y - 170) < 7) is = [190, 85, 90];
      data.set([is[0] + n, is[1] + n, is[2] + n, 255], (y * WIDTH + x) * 4);
    }
  }
  return data;
}

const at = (data: Float32Array, x: number, y: number) => {
  const p = (Math.floor(y) * WIDTH + Math.floor(x)) * 4;
  return [data[p], data[p + 1], data[p + 2]];
};

const whole = (data: Float32Array) => ({
  width: WIDTH,
  height: HEIGHT,
  read(box: { x: number; y: number; width: number; height: number }) {
    const out = new Float32Array(box.width * box.height * 4);
    for (let y = 0; y < box.height; y++) {
      const from = ((box.y + y) * WIDTH + box.x) * 4;
      out.set(data.subarray(from, from + box.width * 4), y * box.width * 4);
    }
    return out;
  },
  write(
    box: { x: number; y: number; width: number; height: number },
    part: Uint8ClampedArray | Float32Array,
  ) {
    for (let y = 0; y < box.height; y++) {
      data.set(
        part.subarray(y * box.width * 4, (y + 1) * box.width * 4),
        ((box.y + y) * WIDTH + box.x) * 4,
      );
    }
  },
});

const SKINS: Record<string, Rgb> = {
  pale: [236, 200, 180],
  tan: [205, 135, 98],
  dark: [104, 66, 48],
};
const PUPILS: Record<string, Rgb> = {
  'deep red': [150, 22, 26],
  red: [215, 45, 48],
  'pale, over-lit': [255, 140, 135],
  'nearly orange': [235, 105, 45],
};
const IRIS: Rgb = [92, 62, 44];

describe('a pupil in a circle', () => {
  for (const [skin, color] of Object.entries(SKINS)) {
    for (const [name, pupil] of Object.entries(PUPILS)) {
      for (const r of [3, 6, 12]) {
        it(`${name}, ${r} px, on ${skin} skin: found by a press beside its middle and dark after`, () => {
          const eyes = [100, 200].map((x) => ({
            x,
            y: 80,
            r,
            pupil,
            iris: IRIS,
          }));
          const data = face(color, eyes);
          const before = Float32Array.from(data);
          const found = eyes.map((eye) =>
            pupilAt(
              data,
              WIDTH,
              HEIGHT,
              { x: eye.x + r * 0.6, y: eye.y - r * 0.5 },
              HEIGHT,
            ),
          );
          for (const [i, each] of found.entries()) {
            expect(each).not.toBeNull();
            const { pupil: got } = each as NonNullable<typeof each>;
            expect(
              Math.hypot(got.cx - eyes[i].x, got.cy - eyes[i].y),
            ).toBeLessThan(1.5);
            expect(Math.abs(got.reach - r)).toBeLessThan(1.5);
          }
          const marks = found.flatMap((each) =>
            each ? [eyeMark(each.circle, WIDTH, HEIGHT)] : [],
          );
          const count = fixEyes(whole(data), marks, { pupil: 50, darken: 50 });
          expect(count).toBe(2);
          for (const eye of eyes) {
            const [red, green, blue] = at(
              data,
              eye.x + r * 0.4,
              eye.y + r * 0.4,
            );
            expect(Math.max(red, green, blue)).toBeLessThan(75);
            expect(red - Math.max(green, blue)).toBeLessThan(12);
            // The glint in it is as it was.
            if (r > 5) {
              const [x, y] = [eye.x - r / 3, eye.y - r / 3];
              const glint = at(data, x, y);
              at(before, x, y).forEach((v, c) => {
                expect(Math.abs(glint[c] - v)).toBeLessThan(12);
              });
            }
          }
          // What is round them is, to the byte.
          let off = 0;
          for (let y = 0; y < HEIGHT; y++) {
            for (let x = 0; x < WIDTH; x++) {
              const far = Math.min(
                ...eyes.map((eye) => Math.hypot(x - eye.x, y - eye.y)),
              );
              const p = (y * WIDTH + x) * 4;
              if (far > r + 4 && data[p] !== before[p]) off++;
            }
          }
          expect(off).toBe(0);
        });
      }
    }
  }

  it('is not there in an eye without one, on skin, or in lips', () => {
    for (const skin of Object.values(SKINS)) {
      const data = face(skin, [
        { x: 100, y: 80, r: 6, pupil: [14, 12, 12], iris: IRIS },
        { x: 200, y: 80, r: 6, pupil: [14, 12, 12], iris: [92, 120, 140] },
      ]);
      const look = (x: number, y: number, r?: number) =>
        pupilAt(data, WIDTH, HEIGHT, { x, y, r }, HEIGHT);
      expect(look(100, 80)).toBeNull();
      expect(look(200, 80)).toBeNull();
      expect(look(50, 30)).toBeNull();
      expect(look(150, 170)).toBeNull();
    }
  });

  it('is found in a circle a hand put, too small for it or much larger', () => {
    const eye = { x: 100, y: 80, r: 10, pupil: PUPILS.red, iris: IRIS };
    const data = face(SKINS.tan, [eye]);
    for (const r of [9, 14, 30]) {
      const found = pupilAt(data, WIDTH, HEIGHT, { x: 101, y: 79, r }, HEIGHT);
      expect(Math.abs((found?.pupil.reach ?? 0) - 10)).toBeLessThan(1.5);
    }
  });

  it('is the same in its mark as where it was pressed, at any size', () => {
    const eye = { x: 100, y: 80, r: 10, pupil: PUPILS.red, iris: IRIS };
    const data = face(SKINS.pale, [eye]);
    const found = pupilAt(data, WIDTH, HEIGHT, { x: 97, y: 82 }, HEIGHT);
    if (!found) throw new Error('none');
    const mark = eyeMark(found.circle, WIDTH, HEIGHT);
    const back = eyeCircle(mark, WIDTH, HEIGHT);
    expect(back.r).toBeCloseTo(found.circle.r, 6);
    expect(pupilIn(data, WIDTH, HEIGHT, back)?.reach).toBe(found.pupil.reach);
  });
});

describe('a pet’s eyes', () => {
  const SHINES: Record<string, { shine: Rgb; fur: Rgb; iris: Rgb }> = {
    'green on black fur': {
      shine: [120, 235, 150],
      fur: [34, 32, 31],
      iris: [60, 62, 30],
    },
    'yellow on ginger fur': {
      shine: [250, 225, 120],
      fur: [170, 112, 66],
      iris: [120, 105, 50],
    },
    'blue-green on white fur': {
      shine: [80, 205, 215],
      fur: [214, 210, 205],
      iris: [110, 130, 120],
    },
    'white on grey fur': {
      shine: [248, 250, 246],
      fur: [120, 118, 116],
      iris: [84, 80, 60],
    },
  };
  for (const [name, { shine, fur, iris }] of Object.entries(SHINES)) {
    it(`${name}: dark after, with a light in it`, () => {
      const eye = { x: 120, y: 90, r: 12, pupil: shine, iris };
      const data = face(fur, [eye]);
      const found = pupilAt(
        data,
        WIDTH,
        HEIGHT,
        { x: 124, y: 88 },
        HEIGHT,
        'pet',
      );
      expect(Math.abs((found?.pupil.reach ?? 0) - 12)).toBeLessThan(2.5);
      if (!found) return;
      fixEyes(whole(data), [eyeMark(found.circle, WIDTH, HEIGHT)], {
        pupil: 50,
        darken: 60,
        kind: 'pet',
        catchlight: true,
      });
      expect(Math.max(...at(data, 124, 95))).toBeLessThan(70);
      const { cx, cy, reach } = found.pupil;
      const light = at(data, cx - reach * 0.35, cy - reach * 0.35);
      expect(Math.min(...light)).toBeGreaterThan(200);
    });
  }

  it('glowing past its edge onto fur as white as it: a round pupil, the fur beyond it as it was', () => {
    const data = face([40, 38, 36], []);
    const [cx, cy, r] = [120, 90, 9];
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const p = (y * WIDTH + x) * 4;
        // White fur from beside it on, and the glow a flash leaves.
        if (x > cx + r + 5) data.set([205, 200, 196], p);
        const glow = Math.max(0, 1 - Math.max(0, d - r) / (0.9 * r));
        [255, 225, 130].forEach((v, c) => {
          data[p + c] += (v - data[p + c]) * glow;
        });
        if (d < r * 0.6) data.set([255, 255, 255], p);
      }
    }
    const before = Float32Array.from(data);
    const found = pupilAt(
      data,
      WIDTH,
      HEIGHT,
      { x: cx - 6, y: cy + 3 },
      HEIGHT,
      'pet',
    );
    if (!found) throw new Error('none');
    const { cx: x, cy: y } = found.pupil;
    expect(Math.hypot(x - cx, y - cy)).toBeLessThan(3);
    fixEyes(whole(data), [eyeMark(found.circle, WIDTH, HEIGHT)], {
      pupil: 50,
      darken: 50,
      kind: 'pet',
    });
    expect(Math.max(...at(data, cx + 3, cy + 3))).toBeLessThan(45);
    let off = 0;
    for (let p = 0; p < data.length; p += 4) {
      const [i, j] = [(p / 4) % WIDTH, Math.floor(p / 4 / WIDTH)];
      if (Math.hypot(i - cx, j - cy) > 2.4 * r && data[p] !== before[p]) off++;
    }
    expect(off).toBe(0);
  });
});
