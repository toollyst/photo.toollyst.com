import { describe, expect, it } from 'vitest';
import { applyHomography } from '../../src/core/place/placement';
import { kindsWith } from '../../src/layers';
import type { StepJob } from '../../src/render/protocol';
import {
  colorsUnder,
  photoSideOf,
  photoUnder,
  sceneUnder,
} from '../../src/render/scene';

/* Which picture the photo's depth is asked of, and where that lies on the canvas. */

const SIZE = { width: 1200, height: 800 };

const job = (
  kind: string,
  props: Record<string, unknown> = {},
  extra: Partial<StepJob> = {},
): StepJob => ({
  id: kind,
  enabled: true,
  layers: [{ id: 'a', kind, props }],
  ...extra,
});

const blur = job('blur', { method: 'depth' });

/** Where a place (0–1) of the photo is on what the last job is drawn on. */
const placed = (jobs: StepJob[], x: number, y: number) => {
  const found = sceneUnder(jobs, jobs.length - 1, SIZE);
  return (
    found &&
    applyHomography(found.map, x, y).map((n) => Math.round(n * 1e6) / 1e6)
  );
};

describe('the photo under what crops it', () => {
  it('starts after Camera RAW, its noise and its lens, hidden or not', () => {
    const side = { photoSide: true as const };
    expect(photoSideOf([])).toBe(0);
    expect(
      photoSideOf([
        job('raw', {}, side),
        job('denoise', {}, { ...side, enabled: false }),
        job('lens-correction', {}, side),
        job('crop'),
        blur,
      ]),
    ).toBe(3);
  });

  it('is where it was with nothing done to it', () => {
    expect(placed([blur], 0.3, 0.7)).toEqual([0.3, 0.7]);
  });

  it('goes with a crop, a turn, a mirror and a size', () => {
    const crop = job('crop', {
      area: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 },
    });
    expect(placed([crop, blur], 0.5, 0.5)).toEqual([0.5, 0]);
    expect(placed([crop, blur], 0.25, 0.75)).toEqual([0, 1]);
    expect(placed([job('transform', { rotate: 90 }), blur], 0.1, 0.2)).toEqual([
      0.8, 0.1,
    ]);
    expect(
      placed([job('transform', { flipH: true }), crop, blur], 0.75, 0.5),
    ).toEqual([0, 0]);
    expect(
      placed([job('resize', { mode: 'scale', scale: 10 }), blur], 0.3, 0.7),
    ).toEqual([0.3, 0.7]);
  });

  it('is the same scene under color, texture and what heals', () => {
    const over = ['adjust', 'curve', 'heal', 'dodge', 'face', 'red-eye'];
    expect(placed([...over.map((kind) => job(kind)), blur], 0.3, 0.7)).toEqual([
      0.3, 0.7,
    ]);
  });

  it.each(['clone', 'patch', 'inpaint', 'liquify', 'body', 'image', 'text'])(
    'may be another scene under %s, which hidden changes nothing',
    (kind) => {
      expect(placed([job(kind), blur], 0.3, 0.7)).toBeNull();
      expect(
        placed([job(kind, {}, { enabled: false }), blur], 0.3, 0.7),
      ).toEqual([0.3, 0.7]);
    },
  );

  it('is not told on a layer, over one, or where only drawing says', () => {
    expect(placed([{ ...blur, board: 'b' }], 0.3, 0.7)).toBeNull();
    expect(
      placed([job('adjust', {}, { board: 'b' }), blur], 0.3, 0.7),
    ).toBeNull();
    for (const kind of ['border', 'trim', 'framing']) {
      expect(placed([job(kind), blur], 0.3, 0.7)).toBeNull();
    }
  });
});

describe('the photo under color layers', () => {
  const crop = job('crop', {
    area: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 },
  });
  const under = (...jobs: StepJob[]) =>
    colorsUnder([...jobs, job('balance')], jobs.length, SIZE);

  it('is told with those that give a part of it its color, in their order', () => {
    const found = under(
      job('lens-correction', {}, { photoSide: true }),
      crop,
      job('adjust', { exposure: 20 }),
      job('heal'),
      job('hue', {}, { enabled: false }),
      job('vignette', { amount: -40 }),
      job('curve'),
      job('presence', { clarity: 30 }),
    );
    expect(found?.through.map(({ id }) => id)).toEqual([
      'adjust',
      'curve',
      'presence',
    ]);
    expect(found?.size).toEqual({ width: 600, height: 200 });
    expect(found && applyHomography(found.map, 0.25, 0.5)).toEqual([0, 0]);
  });

  it.each([
    ['has to see all of it', job('presence', { dehaze: 20 })],
    ['has to see all of it', job('levels', { auto: true })],
    ['has a mask', job('adjust', { mask: 'rect' })],
    ['draws something', job('text')],
    ['is on another layer', job('adjust', {}, { board: 'b' })],
  ])('isn’t where one %s', (_, between) => {
    expect(under(crop, between)).toBeNull();
    expect(under(crop, { ...between, enabled: false })).not.toBeNull();
  });
});

describe('what keeps the scene', () => {
  it('is said by the kinds that only change how it looks', () => {
    expect(kindsWith('keepsScene').sort()).toEqual([
      'adjust',
      'assign-profile',
      'balance',
      'black-white',
      'blur',
      'brightness-contrast',
      'calibration',
      'channel-mixer',
      'color-balance',
      'color-grading',
      'colorize',
      'convert-profile',
      'curve',
      'deblur',
      'denoise',
      'dodge',
      'duotone',
      'equalize',
      'exposure',
      'face',
      'few-colors',
      'filter',
      'gradient-map',
      'grain',
      'hdr-toning',
      'heal',
      'high-pass',
      'hue',
      'hue-saturation',
      'levels',
      'lut',
      'match',
      'median',
      'mixer',
      'noise-reduction',
      'photo-filter',
      'point-color',
      'posterize',
      'presence',
      'red-eye',
      'selective-color',
      'sharpen',
      'threshold',
      'tone',
      'vignette',
    ]);
  });
});

describe('the photo under what only crops and retouches it', () => {
  /** Where a place (0–1) of the photo is on what the last job is drawn on. */
  const lies = (jobs: StepJob[], x: number, y: number) => {
    const found = photoUnder(jobs, jobs.length - 1, SIZE);
    return (
      found &&
      applyHomography(found.map, x, y).map((n) => Math.round(n * 1e6) / 1e6)
    );
  };
  const heal = job('heal');
  const crop = job('crop', {
    area: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 },
  });

  it('is under a crop, a turn and any retouching', () => {
    expect(lies([heal], 0.3, 0.7)).toEqual([0.3, 0.7]);
    const over = ['clone', 'heal', 'inpaint', 'patch', 'dodge'];
    expect(
      lies([crop, ...over.map((kind) => job(kind)), heal], 0.5, 0.5),
    ).toEqual([0.5, 0]);
    expect(lies([job('transform', { rotate: 90 }), heal], 0.1, 0.2)).toEqual([
      0.8, 0.1,
    ]);
  });

  it.each(['adjust', 'curve', 'image', 'text', 'liquify', 'face'])(
    'is not what shows under %s, which hidden changes nothing',
    (kind) => {
      expect(lies([crop, job(kind), heal], 0.5, 0.5)).toBeNull();
      expect(
        lies([crop, job(kind, {}, { enabled: false }), heal], 0.5, 0.5),
      ).toEqual([0.5, 0]);
    },
  );

  it('is not what is on a layer of its own', () => {
    const board = { board: { id: 'b' } } as unknown as Partial<StepJob>;
    expect(lies([crop, job('image', {}, board), heal], 0.5, 0.5)).toBeNull();
    expect(lies([crop, job('heal', {}, board)], 0.5, 0.5)).toBeNull();
  });
});
