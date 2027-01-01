import { describe, expect, it } from 'vitest';

import { inkAmounts, type SpotInks } from '../../src/color/spots';
import { inkJobs, inksIn } from '../../src/render/export/ink-jobs';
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
