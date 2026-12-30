import { describe, expect, it } from 'vitest';
import { lettersHole, PLAIN, unevenness } from '../../src/reading/hole';
import { inkOf, toneOf } from '../../src/reading/ink';
import { inkBox, inkEdges } from '../../src/reading/likeness';
import { tiltOf } from '../../src/reading/tilt';
import { inLetters, painted } from './line';
import { fromPathData } from './rings';

const LINE = { x: 150, y: 30, width: 240, height: 40, angle: 0 };
const RIM = 10;
const DARK = [30, 40, 90];
/** A wall in the light: a little brighter to the right. */
const wall = (x: number) => [200 + x / 10, 190 + x / 10, 170 + x / 10];

const strip = (
  letters: (x: number, y: number) => boolean,
  behind: (x: number) => number[] = wall,
) => painted(300, 60, (x, y) => (letters(x, y) ? DARK : behind(x)));

describe('the ink of a line', () => {
  const letters = inLetters(LINE, { stroke: 8, gap: 12 });
  const seen = strip(letters);
  const ink = inkOf(seen, RIM);

  it('is told from what is behind it, which is told too', () => {
    if (!ink) throw new Error('no ink');
    let off = 0;
    for (let y = 0; y < 60; y++)
      for (let x = 0; x < 300; x++) {
        const should = letters(x + 0.5, y + 0.5) ? 255 : 0;
        off += Math.abs(ink.cover[y * 300 + x] - should) / 255;
      }
    // Of 5,000 pixels of ink.
    expect(off).toBeLessThan(250);
    ink.color.forEach((each, c) => {
      expect(Math.abs(each - DARK[c])).toBeLessThan(6);
    });
    const middle = (30 * 300 + 150) * 3;
    expect(Math.abs(ink.ground[middle] - 215)).toBeLessThan(6);
    expect(inkBox(ink)).toEqual({ left: 30, top: 10, right: 258, bottom: 50 });
  });

  it('is nothing on a bare wall', () => {
    expect(
      inkOf(
        strip(
          () => false,
          () => [210, 200, 180],
        ),
        RIM,
      ),
    ).toBeNull();
  });

  it('is all there is a hole for, and hardly more', () => {
    if (!ink) throw new Error('no ink');
    const inHole = fromPathData(lettersHole(seen, ink, true), 300, 60);
    let [inked, held, all] = [0, 0, 0];
    for (let y = 0; y < 60; y++)
      for (let x = 0; x < 300; x++) {
        const there = inHole(x + 0.5, y + 0.5);
        all += there ? 1 : 0;
        if (!letters(x + 0.5, y + 0.5)) continue;
        inked += 1;
        held += there ? 1 : 0;
      }
    expect(held).toBe(inked);
    expect(all).toBeLessThan(300 * 60 * 0.75);
  });

  it('lies on something plain, or not', () => {
    if (!ink) throw new Error('no ink');
    expect(unevenness(seen, ink)).toBeLessThan(PLAIN);
    const boards = (x: number) =>
      Math.floor(x / 5) % 2 ? [230, 210, 180] : [170, 150, 120];
    const rough = strip(letters, boards);
    const on = inkOf(rough, RIM);
    if (!on) throw new Error('no ink');
    expect(unevenness(rough, on)).toBeGreaterThan(PLAIN);
  });
});

describe('small letters, nowhere all ink', () => {
  // Strokes of 1.2 pixels.
  const small = { x: 80, y: 12.3, width: 120, height: 11, angle: 0 };
  const letters = inLetters(small, { stroke: 1.2, gap: 3.1 });
  const seen = painted(160, 24, (x, y) => (letters(x, y) ? DARK : wall(0)));

  it('are as dark as all of their ink says', () => {
    const ink = inkOf(seen, 4);
    const box = ink && inkBox(ink);
    const tone = ink && box && toneOf(seen, ink, box);
    if (!tone) throw new Error('no ink');
    let covers = 0;
    for (let y = 0; y < 24 * 8; y++)
      for (let x = 0; x < 160 * 8; x++)
        covers += letters((x + 0.5) / 8, (y + 0.5) / 8) ? 1 / 64 : 0;
    tone.covering(covers).forEach((each, c) => {
      expect(Math.abs(each - DARK[c])).toBeLessThan(16);
    });
    // Said to cover far more than they do, they are no lighter than they are seen.
    expect(tone.covering(covers * 5)).toEqual(tone.darkest);
  });
});

describe('where the ink ends', () => {
  it('is told finer than a pixel', () => {
    // From 10.5 to 50.25 down.
    const line = { ...LINE, y: 30.375, height: 39.75 };
    const ink = inkOf(strip(inLetters(line, { stroke: 8, gap: 12 })), RIM);
    const box = ink && inkBox(ink);
    if (!ink || !box) throw new Error('no ink');
    const edges = inkEdges(ink, box);
    expect(Math.abs(edges.top - 10.5)).toBeLessThan(0.2);
    expect(Math.abs(edges.bottom - 50.25)).toBeLessThan(0.3);
    expect(Math.abs(edges.left - 30)).toBeLessThan(0.1);
  });
});

describe('how far a line is turned in its strip', () => {
  const at = (angle: number) => {
    const ink = inkOf(
      strip(inLetters({ ...LINE, angle }, { stroke: 6, gap: 10 })),
      RIM,
    );
    if (!ink) throw new Error('no ink');
    return ink;
  };

  it('is read off the row its letters stand on', () => {
    for (const angle of [-0.8, 0, 0.7])
      expect(Math.abs(tiltOf(at(angle)) - angle)).toBeLessThan(0.25);
  });

  it('is what it likely is, where that is as good', () => {
    expect(tiltOf(at(0.1), 0)).toBe(0);
  });
});
