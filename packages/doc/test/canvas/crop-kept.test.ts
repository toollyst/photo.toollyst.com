import {
  EFFECT_FIELDS,
  type FormValues,
  layerSchema,
  layerSpecs,
  type Placement,
  type PropSpec,
  type Size,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  editEffects,
  editStepProps,
  type Reframe,
  reframeStep,
  type Step,
  stepLayers,
} from '../../src';
import { sentStep } from '../../src/mask/mask-sent';
import { withinRange } from '../../src/prop-range';
import { after, EMPTY } from '../fixtures';

/*
 * What a person set is theirs, whatever the crop (docs/build/items/S-28.md):
 * every value of every kind of layer, on a photo cropped to a seventh of its
 * sides and back, and on a canvas made four times as large and back. A new
 * kind, and a new value, are in here by themselves.
 */

const PHOTO: Size = { width: 3000, height: 2000 };
const there = (to: Size, x: number, y: number): [Reframe, Reframe] => [
  { from: PHOTO, to, at: { x, y } },
  { from: to, to: PHOTO, at: { x: -x, y: -y } },
];
const WAYS = {
  'cropped and back': there({ width: 450, height: 300 }, -1200, -800),
  'on a larger canvas and back': there(
    { width: 12_000, height: 8000 },
    100,
    100,
  ),
};

/** Canvas steps: they are what crops, not what is cropped. */
const CANVAS = new Set(['crop']);

const FRAME = { x: 0.02, y: 0.05, width: 0.9, height: 0.9 };
const LEAF = [
  {
    closed: true,
    points: [
      { x: 0.02, y: 0.03, out: { x: 0.2, y: 0.01 } },
      { x: 0.97, y: 0.1 },
      { x: 0.5, y: 0.95 },
    ],
  },
];
const effectsAt = (share: number) =>
  Object.entries(EFFECT_FIELDS).map(([type, fields]) => ({
    type,
    ...Object.fromEntries(
      Object.entries(fields).flatMap(([key, field]) =>
        field.kind === 'number'
          ? [[key, Number.isFinite(field.max) ? field.max * share : 90]]
          : [],
      ),
    ),
  }));

/** Values of a prop that are hard to keep: at its ends, and between. */
function samplesOf(prop: PropSpec): unknown[] {
  switch (prop.type) {
    case 'number': {
      const least = Number.isFinite(prop.min) ? prop.min : -500;
      const most = Number.isFinite(prop.max) ? prop.max : 500;
      return [least, least + (most - least) * 0.3, most];
    }
    case 'rect':
      return [FRAME, { x: 0.05, y: 0.05, width: 0.1, height: 0.1 }];
    case 'transform':
      return [{ ...FRAME, rotation: 10 }];
    case 'line':
      return [{ x1: 0.02, y1: 0.05, x2: 0.97, y2: 0.9 }];
    case 'strokes':
      return [
        [
          {
            erase: false,
            size: 60,
            soft: 90,
            points: [0.02, 0.05, 0.97, 0.9],
            from: { x: 0.9, y: 0.1 },
          },
        ],
      ];
    case 'appearance':
      return [
        [
          {
            paint: 'color',
            type: 'stroke',
            color: '#ff0000',
            width: 100,
            dashes: [50, 40],
            x: 80,
            y: -80,
            effects: effectsAt(1),
          },
        ],
      ];
    case 'effects':
      return [effectsAt(1), effectsAt(0.3)];
    case 'path':
      return [LEAF];
    case 'paints':
      return [
        [
          { x: 0.5, y: 0.5, color: '#ff0000', width: 100 },
          { x: 0.6, y: 0.5, color: '#00ff00' },
        ],
      ];
    case 'colorPoints':
      return [
        [
          { x: 0.1, y: 0.1, color: '#ff0000', spread: 100 },
          { x: 0.9, y: 0.9, color: '#00ff00', spread: 5 },
        ],
      ];
    case 'pins':
      return [[{ x: 0.02, y: 0.05, blur: 50 }]];
    case 'landmarks':
      return [Array.from({ length: prop.count * 2 }, (_, i) => (i % 97) / 97)];
    case 'placements':
      return [[{ ...FRAME, rotation: 10 }]];
    default:
      return [];
  }
}

/** The same but for what counting it there and back leaves. */
function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= Math.max(1e-4, Math.abs(a) * 1e-3);
  }
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) {
    return a === b;
  }
  const [one, other] = [a, b] as Record<string, unknown>[];
  return [...new Set([...Object.keys(one), ...Object.keys(other)])].every(
    (key) => same(one[key], other[key]),
  );
}

/** Settings of its choices that show a value: a hidden one isn't in use. */
function shownWith(
  schema: Record<string, PropSpec>,
  prop: PropSpec,
): FormValues {
  const usual = Object.fromEntries(
    Object.entries(schema).map(([key, { default: value }]) => [key, value]),
  );
  const ways: FormValues[] = [{}];
  for (const [key, each] of Object.entries(schema)) {
    if (each.type === 'boolean') ways.push({ [key]: true }, { [key]: false });
    if (each.type !== 'select') continue;
    for (const { value } of each.options) ways.push({ [key]: value });
  }
  const way = ways.find(
    (some) => prop.visible?.({ ...usual, ...some }) ?? true,
  );
  return way ?? {};
}

describe.each(Object.entries(WAYS))('%s', (_, [away, back]) => {
  it.each(Object.values(layerSpecs).filter(({ kind }) => !CANVAS.has(kind)))(
    '$kind has what it had',
    (spec) => {
      const schema = layerSchema(spec) as Record<string, PropSpec>;
      const lost: string[] = [];
      for (const [key, prop] of Object.entries(schema)) {
        for (const value of samplesOf(prop)) {
          const step: Step = {
            id: 'step',
            toolId: `layer:${spec.kind}`,
            enabled: true,
            values: { ...shownWith(schema, prop), [key]: value } as FormValues,
          };
          const at = (some: Step) => stepLayers(some)?.[0]?.props[key];
          const [had, has] = [
            at(step),
            at(reframeStep(reframeStep(step, away), back)),
          ];
          if (same(had, has)) continue;
          lost.push(`${key}: ${JSON.stringify(had)} → ${JSON.stringify(has)}`);
        }
      }
      expect(lost).toEqual([]);
    },
    // Hundreds of values of a path, each there and back: a second, and many
    // times that on a machine with other tests at work.
    30_000,
  );
});

it('a box on whole pixels is on them on the cropped photo too', () => {
  const [away] = there({ width: 903, height: 602 }, -1200, -800);
  const box = { x: 1500, y: 1000, width: 150, height: 100 };
  const { values } = reframeStep(
    {
      id: 'step',
      toolId: 'layer:shape',
      enabled: true,
      values: {
        placement: {
          x: box.x / PHOTO.width,
          y: box.y / PHOTO.height,
          width: box.width / PHOTO.width,
          height: box.height / PHOTO.height,
          rotation: 0,
        },
      },
    },
    away,
  );
  const { x, y, width, height } = values.placement as Placement;
  // A ten-thousandth of a pixel off draws a faint column beside it, which
  // a bevel makes a bright one of.
  for (const [at, wanted] of [
    [x * 903, 300],
    [y * 602, 200],
    [(x + width) * 903, 450],
    [(y + height) * 602, 300],
  ]) {
    expect(Math.abs(at - wanted)).toBeLessThan(1e-5);
  }
});

describe('what is given keeps its least and most', () => {
  const cropped = (toolId: string, values: FormValues) =>
    reframeStep(
      { id: 'step', toolId, enabled: true, values },
      WAYS['cropped and back'][0],
    );

  it('to another photo, by a file, and one of an effect', () => {
    const blur = cropped('layer:blur', { radius: 40 });
    expect(blur.values.radius).toBeCloseTo(266.667, 2);
    expect(sentStep(EMPTY, blur)?.values.radius).toBe(200);
    // One within them goes as it is, the very step.
    const small = cropped('layer:blur', { radius: 2 });
    expect(sentStep(EMPTY, small)).toBe(small);
    expect(withinRange('blur', 'radius', 900)).toBe(200);
    expect(withinRange('blur', 'radius', 0)).toBe(0.0005);
  });

  it('changing one value of an effect leaves the others what a crop made them', () => {
    const path = cropped('layer:path', {
      path: LEAF,
      effects: [{ type: 'scribble', width: 9, spacing: 20 }],
    } as FormValues);
    const photo = { ...EMPTY, steps: [path] };
    const effectsOf = (step: Step) => stepLayers(step)?.[0]?.props.effects;
    expect(effectsOf(path)).toMatchObject([
      { width: 60, spacing: expect.closeTo(133.33, 1) },
    ]);
    const changed = after(
      photo,
      editEffects(photo, 'step', {
        action: 'change',
        index: 0,
        entry: { width: 80 },
      }),
    );
    expect(effectsOf(changed.steps[0])).toMatchObject([
      { width: 10, spacing: expect.closeTo(133.33, 1) },
    ]);
  });

  it('another value of a layer changed, those past their most stay', () => {
    const photo = {
      ...EMPTY,
      steps: [cropped('layer:blur', { radius: 40, scope: 'inside' })],
    };
    const { steps } = after(
      photo,
      editStepProps(photo, 'step', [['layer.shape', 'ellipse']]),
    );
    expect(steps[0].values.radius).toBeCloseTo(266.667, 2);
  });
});
