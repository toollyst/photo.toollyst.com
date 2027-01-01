import { describe, expect, it } from 'vitest';

import {
  inkAmounts,
  layInks,
  type SpotInks,
  trapInks,
} from '../../src/color/spots';
import { inkJobs, inksIn } from '../../src/render/press/ink-jobs';
import type { StepJob } from '../../src/render/protocol';

const RED = '#c8102f';
const PALE = '#e48898';
const GOLD = '#c9a02d';

const SPOTS: SpotInks = {
  inks: [
    { name: 'Red', cmyk: [0, 1, 0.8, 0.1], solid: RED },
    { name: 'Gold', cmyk: [0.2, 0.3, 0.8, 0], solid: GOLD },
    { name: 'Not used', cmyk: [1, 0, 0, 0], solid: '#0000ff' },
  ],
  marks: {
    [RED]: { ink: 0, tint: 1 },
    [PALE]: { ink: 0, tint: 0.4 },
    [GOLD]: { ink: 1, tint: 1, over: true },
  },
  over: ['gold'],
};

const job = (id: string, props: Record<string, unknown>): StepJob => ({
  id,
  enabled: true,
  layers: [{ id: 'layer', kind: 'shape', props }],
});
const JOBS = [
  job('photo', { fill: '#123456' }),
  job('red', { fill: RED, stops: [{ color: PALE }, { color: '#00ff00' }] }),
  job('gold', { fill: GOLD }),
  job('both', { fill: GOLD, stroke: '#00ff00' }),
];
const props = (jobs: StepJob[]) => jobs.map(({ layers }) => layers[0].props);

describe('steps drawn to tell an ink', () => {
  it('finds the inks that are used', () => {
    expect(inksIn(JOBS, SPOTS)).toEqual([0, 1]);
    expect(inksIn(JOBS.slice(0, 1), SPOTS)).toEqual([]);
  });

  it('leaves the inks white for the press’s four, and what is laid over out of them', () => {
    const made = inkJobs(JOBS, SPOTS, null);
    expect(made[0]).toBe(JOBS[0]);
    expect(props(made)).toEqual([
      { fill: '#123456' },
      { fill: '#ffffff', stops: [{ color: '#ffffff' }, { color: '#00ff00' }] },
      { fill: '#ffffff', opacity: 0 },
      { fill: '#ffffff', stroke: '#00ff00', blend: 'multiply' },
    ]);
  });

  it('draws an ink as the gray of its tint, what is laid over it in the way of its own alone', () => {
    expect(props(inkJobs(JOBS, SPOTS, 0, true))[1]).toEqual({
      fill: '#000000',
      stops: [{ color: '#999999' }, { color: '#00ff00' }],
    });
    expect(props(inkJobs(JOBS, SPOTS, 1, true)).slice(1)).toEqual([
      { fill: '#ffffff', stops: [{ color: '#ffffff' }, { color: '#00ff00' }] },
      { fill: '#000000' },
      { fill: '#000000', stroke: '#00ff00' },
    ]);
  });
});

describe('how much of an ink there is', () => {
  it('is what the gray picture is darker by, where it shows', () => {
    const white = new Uint8ClampedArray([
      255, 255, 255, 255, 255, 255, 255, 128, 90, 20, 30, 255, 255, 255, 255, 0,
    ]);
    const gray = new Uint8ClampedArray([
      153, 153, 153, 255, 0, 0, 0, 128, 90, 20, 30, 255, 0, 0, 0, 0,
    ]);
    expect([...inkAmounts(white, gray)]).toEqual([102, 128, 0, 0]);
  });
});

describe('a trap', () => {
  /** A row of 12: the picture on the left, an ink on the right. */
  const row = (rgb: [number, number, number]) => {
    const pixels = new Uint8ClampedArray(12 * 4).fill(255);
    for (let x = 0; x < 6; x++) pixels.set(rgb, x * 4);
    const amounts = new Uint8Array(12);
    amounts.fill(200, 6);
    return { pixels, amounts };
  };

  it('takes a lighter ink into what it meets', () => {
    const { pixels, amounts } = row([20, 30, 60]);
    const was = pixels.slice();
    trapInks({ pixels, width: 12 }, [{ solid: '#ffd400', amounts }], 2);
    expect([...amounts]).toEqual([
      0, 0, 0, 0, 200, 200, 200, 200, 200, 200, 200, 200,
    ]);
    expect(pixels).toEqual(was);
  });

  it('takes what is lighter under a darker ink', () => {
    const { pixels, amounts } = row([250, 220, 120]);
    const had = amounts.slice();
    trapInks({ pixels, width: 12 }, [{ solid: '#101840', amounts }], 2);
    expect(amounts).toEqual(had);
    expect([...pixels.subarray(6 * 4, 9 * 4)]).toEqual([
      250, 220, 120, 255, 250, 220, 120, 255, 255, 255, 255, 255,
    ]);
  });

  it('leaves an ink laid over the picture as it is', () => {
    const { pixels, amounts } = row([20, 30, 60]);
    for (let x = 6; x < 12; x++) pixels.set([20, 30, 60], x * 4);
    const had = amounts.slice();
    trapInks({ pixels, width: 12 }, [{ solid: '#ffd400', amounts }], 2);
    expect(amounts).toEqual(had);
  });

  it('leaves an edge on bare paper', () => {
    const { pixels, amounts } = row([255, 255, 255]);
    const had = amounts.slice();
    trapInks({ pixels, width: 12 }, [{ solid: '#ffd400', amounts }], 2);
    expect(amounts).toEqual(had);
  });
});

describe('inks on paper', () => {
  it('darken what is under them by as much as there is', () => {
    const pixels = new Uint8ClampedArray([
      255, 255, 255, 255, 200, 100, 50, 255, 9, 9, 9, 255,
    ]);
    layInks(pixels, [
      { solid: '#ff8000', amounts: Uint8Array.from([255, 255, 0]) },
    ]);
    expect([...pixels]).toEqual([
      255, 128, 0, 255, 200, 50, 0, 255, 9, 9, 9, 255,
    ]);
  });
});
