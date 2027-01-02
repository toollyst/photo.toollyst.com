import {
  type Affine,
  type Area,
  type AreaShape,
  applyAffine,
  applyHomography,
  type FormValues,
  type Heading,
  layerSchema,
  layerSpecs,
  mapPath,
  type PathData,
  type Placement,
  pictureMap,
  type Rect,
  type Size,
  type Stroke,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  CROP_TOOL,
  canvasMap,
  type Edit,
  editStepProps,
  globalLightOf,
  type PhotoDocument,
  type Step,
  settleOn,
  TURN_TOOL,
  zoneSpans,
} from '../../src';
import { turnedHeading } from '../../src/canvas/canvas-turn';
import { add, EMPTY } from '../fixtures';

/*
 * What is laid over a photo stays on it when the photo is turned, mirrored,
 * straightened and cropped (docs/build/items/S-15.md): checked by where the
 * canvas steps put a place of the photo, not by the sums that move values.
 */

const PHOTO: Size = { width: 1200, height: 800 };

type Point = { x: number; y: number };
type Pin = Point & { blur: number };

const step = (toolId: string, values: FormValues, more = {}): Step => ({
  id: crypto.randomUUID(),
  toolId,
  values,
  enabled: true,
  ...more,
});

const edit = (steps: Step[], photo: PhotoDocument): Edit => ({
  label: '',
  steps,
  selection: photo.selection,
  result: undefined,
});

const settle = (photo: PhotoDocument, steps: Step[]) =>
  settleOn(photo, edit(steps, photo), PHOTO);

const photoWith = (canvas: Step[], layers: Step[], area?: Area) => ({
  ...EMPTY,
  steps: [...canvas, ...layers],
  ...(area ? { area } : {}),
});

type Turn = {
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
  angle?: number;
  edges?: string;
};
const turn = (values: Turn) => step(TURN_TOOL, values);
const crop = (area: Rect) => step(CROP_TOOL, { area, aspect: 'free' });

const RIGHT_TOP = { x: 0.5, y: 0, width: 0.5, height: 0.5 };

/** Every way the photo is turned under what is on it; `level`, its sides stay level. */
const WAYS: { name: string; canvas: Step[]; level: boolean }[] = [
  { name: 'cropped', canvas: [crop(RIGHT_TOP)], level: true },
  { name: 'turned right', canvas: [turn({ rotate: 90 })], level: true },
  { name: 'upside down', canvas: [turn({ rotate: 180 })], level: true },
  { name: 'turned left', canvas: [turn({ rotate: 270 })], level: true },
  { name: 'mirrored', canvas: [turn({ flipH: true })], level: true },
  { name: 'mirrored down', canvas: [turn({ flipV: true })], level: true },
  {
    name: 'turned, mirrored and cropped',
    canvas: [turn({ rotate: 90, flipH: true }), crop(RIGHT_TOP)],
    level: true,
  },
  {
    name: 'straightened by 1.4°',
    canvas: [turn({ angle: 1.4 })],
    level: false,
  },
  {
    name: 'straightened by 12° with its corners kept, turned and mirrored',
    canvas: [turn({ angle: 12, rotate: 270, flipV: true, edges: 'expand' })],
    level: false,
  },
  {
    name: 'straightened and cropped',
    canvas: [
      turn({ angle: -5 }),
      crop({ x: 0.2, y: 0.1, width: 0.6, height: 0.7 }),
    ],
    level: false,
  },
];

const mapsOf = (photo: PhotoDocument) => {
  const [start, end] = zoneSpans(photo).canvas;
  const made = canvasMap(photo, photo.steps.slice(start, end), PHOTO);
  if (!made) throw new Error('no map');
  return made;
};

/** A place on the canvas of a photo, as pixels of the photo itself moved there. */
const placed = (photo: PhotoDocument, [x, y]: readonly number[]) =>
  applyHomography(mapsOf(photo).map, x, y);

const layerOf = (photo: PhotoDocument) => {
  const [start] = zoneSpans(photo).layer;
  return photo.steps[start];
};

const valuesIn = (photo: PhotoDocument): Record<string, unknown> => {
  const layer = layerOf(photo);
  const tool = getTool(layer.toolId);
  if (!tool) throw new Error('no tool');
  return valuesOf(tool, layer);
};

const near = (a: readonly number[], b: readonly number[], within = 0.01) => {
  expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${a} is ${b}`).toBeLessThan(
    within,
  );
};

/** `layer` put on the photo, which is then turned `way`. */
const turnedUnder = (layer: Step, canvas: Step[]) => {
  const before = photoWith([], [layer]);
  return settle(before, [...canvas, layer]);
};

/** Points on the canvas (0–1), as they are after a turn: where the photo went under them. */
function stay(
  was: readonly (readonly number[])[],
  photo: PhotoDocument,
  now: readonly (readonly number[])[],
) {
  const { size } = mapsOf(photo);
  for (const [k, [x, y]] of was.entries()) {
    near(
      [now[k][0] * size.width, now[k][1] * size.height],
      placed(photo, [x * PHOTO.width, y * PHOTO.height]),
    );
  }
}

const pairs = (points: readonly number[]) =>
  Array.from({ length: points.length / 2 }, (_, k) =>
    points.slice(2 * k, 2 * k + 2),
  );

const UNIT = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0.3, 0.6],
];

const BOX: Placement = {
  x: 0.55,
  y: 0.1,
  width: 0.3,
  height: 0.2,
  rotation: 20,
};

/** Strokes keep their points to a millionth of the picture; anything else is the very number. */
const asKept = ({ strokes, ...values }: Record<string, unknown>) => ({
  ...values,
  strokes: (strokes as Stroke[] | undefined)?.map((stroke) => ({
    ...stroke,
    points: stroke.points.map((n) => Math.round(n * 1e5) / 1e5),
  })),
});

describe.each(WAYS)('$name', ({ canvas, level }) => {
  it.each<[string, Placement]>([
    ['a box', BOX],
    ['a slanted, mirrored one', { ...BOX, flipX: true, skewX: 12 }],
    [
      'one in perspective',
      { ...BOX, corners: [0, 0.1, 1, 0, 0.9, 1, 0.1, 0.8] },
    ],
    [
      'one bent',
      {
        ...BOX,
        warp: {
          columns: 2,
          rows: 3,
          points: [0, 0, 1, 0.1, 0.1, 0.5, 1.2, 0.5, 0, 1, 1, 1],
        },
      },
    ],
  ])('%s is over the same pixels, as large as it was', (_, placement) => {
    const layer = step('layer:image', { placement });
    const photo = turnedUnder(layer, canvas);
    const { size } = mapsOf(photo);
    const next = valuesIn(photo).placement as Placement;
    const [was, now] = [pictureMap(placement, PHOTO), pictureMap(next, size)];
    for (const [s, t] of UNIT) {
      near(now(s, t), placed(photo, was(s, t)), 0.05);
    }
  });

  it('text is where it was, and is read left to right', () => {
    const layer = step('layer:text', {
      text: 'Hi',
      position: 'free',
      placement: BOX,
    });
    const photo = turnedUnder(layer, canvas);
    const { size } = mapsOf(photo);
    const next = valuesIn(photo).placement as Placement;
    expect(next.flipX ?? false).toBe(false);
    expect(next.flipY ?? false).toBe(false);
    const corners = (box: Placement, on: Size, move = (p: number[]) => p) =>
      UNIT.slice(0, 4).map(([s, t]) => move([...pictureMap(box, on)(s, t)]));
    const were = corners(BOX, PHOTO, (p) => [...placed(photo, p)]);
    for (const corner of corners(next, size)) {
      expect(
        Math.min(
          ...were.map((p) => Math.hypot(p[0] - corner[0], p[1] - corner[1])),
        ),
      ).toBeLessThan(0.05);
    }
  });

  it('text in a corner of the photo stays in that corner', () => {
    const layer = step('layer:text', {
      text: '© me',
      position: 'bottom-right',
    });
    expect(valuesIn(turnedUnder(layer, canvas)).position).toBe('bottom-right');
  });

  it('strokes, their source, lines, paths and pins are on the pixels they were put on', () => {
    const points = [0.6, 0.1, 0.7, 0.3, 0.9, 0.25];
    const healed = turnedUnder(
      step('layer:heal', {
        strokes: [
          { erase: false, size: 4, points, from: { x: 0.8, y: 0.4 } },
        ] satisfies Stroke[],
      }),
      canvas,
    );
    const [stroke] = valuesIn(healed).strokes as Stroke[];
    stay(pairs(points), healed, pairs(stroke.points));
    stay([[0.8, 0.4]], healed, [[stroke.from?.x ?? 0, stroke.from?.y ?? 0]]);
    const short = ({ width, height }: Size) => Math.min(width, height);
    expect(stroke.size * short(mapsOf(healed).size)).toBeCloseTo(
      4 * short(PHOTO),
      1,
    );

    const lined = turnedUnder(
      step('layer:adjust', {
        mask: 'linear',
        maskLine: { x1: 0.6, y1: 0.1, x2: 0.8, y2: 0.4 },
      }),
      canvas,
    );
    const line = valuesIn(lined).maskLine as Record<string, number>;
    stay(
      [
        [0.6, 0.1],
        [0.8, 0.4],
      ],
      lined,
      [
        [line.x1, line.y1],
        [line.x2, line.y2],
      ],
    );
  });

  it('a filter’s places are where they were, off what is cropped too, and what was moved over goes as far', () => {
    const lit = turnedUnder(
      step('layer:lighting', { light: 'spot', x: 10, y: 70, toX: 60, toY: 20 }),
      canvas,
    );
    const at = valuesIn(lit) as Record<string, number>;
    stay(
      [
        [0.1, 0.7],
        [0.6, 0.2],
      ],
      lit,
      [
        [at.x / 100, at.y / 100],
        [at.toX / 100, at.toY / 100],
      ],
    );
    const patched = turnedUnder(
      step('layer:patch', {
        mask: 'ellipse',
        maskArea: RIGHT_TOP,
        byX: 10,
        byY: -20,
      }),
      canvas,
    );
    const by = valuesIn(patched) as Record<string, number>;
    const { map, size } = mapsOf(patched);
    const unit = Math.min(size.width, size.height) / 100;
    const from = applyHomography(map, 0, 0);
    const to = applyHomography(map, 80, -160);
    near([by.byX * unit, by.byY * unit], [to[0] - from[0], to[1] - from[1]]);
  });

  it('pixels put on the photo lie where they did', () => {
    const lies = { x: 0.6, y: 0.1, width: 0.2, height: 0.1, rotation: 0 };
    const put = turnedUnder(
      step('layer:patch', { mask: 'rect', maskArea: RIGHT_TOP, lies }),
      canvas,
    );
    const now = valuesIn(put).lies as typeof lies;
    stay([[0.7, 0.15]], put, [[now.x + now.width / 2, now.y + now.height / 2]]);
  });

  it('a mask stays what it is while its sides are level, and leans as it was otherwise', () => {
    for (const mask of ['rect', 'ellipse'] as const) {
      const maskArea = { x: 0.6, y: 0.1, width: 0.2, height: 0.3 };
      const layer = step('layer:adjust', { mask, maskArea, maskFeather: 3 });
      const photo = turnedUnder(layer, canvas);
      const values = valuesIn(photo);
      const corners = (box: Rect) =>
        UNIT.map(([s, t]) => [box.x + s * box.width, box.y + t * box.height]);
      if (level) {
        expect(values.mask).toBe(mask);
        const now = corners(values.maskArea as Rect).slice(0, 4);
        const { size } = mapsOf(photo);
        for (const [x, y] of corners(maskArea).slice(0, 4)) {
          const [px, py] = placed(photo, [x * PHOTO.width, y * PHOTO.height]);
          expect(
            Math.min(
              ...now.map(([u, v]) =>
                Math.hypot(u * size.width - px, v * size.height - py),
              ),
            ),
          ).toBeLessThan(0.05);
        }
        continue;
      }
      expect(values.mask).toBe('area');
      const { shape } = (values.maskSelection as Area).parts[0];
      if (shape.kind !== 'moved') throw new Error(shape.kind);
      expect(shape.area.parts[0].shape).toEqual({ kind: mask, rect: maskArea });
      stay(
        corners(maskArea),
        photo,
        corners(maskArea).map(([x, y]) => applyAffine(shape.matrix, x, y)),
      );
    }
    // Pixels cover the picture they were made on, whatever becomes of it.
    const pixels = turnedUnder(
      step('layer:adjust', { mask: 'pixels', maskImage: 'made' }),
      canvas,
    );
    const { shape } = (valuesIn(pixels).maskSelection as Area).parts[0];
    if (shape.kind !== 'moved') throw new Error(shape.kind);
    expect(shape.area.parts[0].shape).toEqual({
      kind: 'pixels',
      asset: 'made',
    });
    stay(
      UNIT,
      pixels,
      UNIT.map(([x, y]) => applyAffine(shape.matrix, x, y)),
    );
  });

  it('the selection goes with it', () => {
    const shapes: Area['parts'] = [
      { op: 'add', shape: { kind: 'rect', rect: RIGHT_TOP } },
      { op: 'subtract', shape: { kind: 'ellipse', rect: RIGHT_TOP } },
      {
        op: 'add',
        shape: {
          kind: 'color',
          x: 0.7,
          y: 0.2,
          tolerance: 20,
          contiguous: true,
        },
      },
      {
        op: 'add',
        shape: { kind: 'object', rect: RIGHT_TOP, at: { x: 0.7, y: 0.2 } },
      },
      { op: 'intersect', shape: { kind: 'pixels', asset: 'made' } },
    ];
    const before = photoWith([], [], {
      parts: shapes,
      feather: 2,
      invert: false,
    });
    const photo = settle(before, canvas);
    const now = (photo.area as Area).parts.map(({ shape }) => shape);
    const corners = UNIT.map(([s, t]) => [0.5 + s / 2, t / 2]);
    for (const shape of now.slice(0, 2)) {
      if (level) {
        expect(['rect', 'ellipse']).toContain(shape.kind);
        continue;
      }
      if (shape.kind !== 'moved') throw new Error(shape.kind);
      stay(
        corners,
        photo,
        corners.map(([x, y]) => applyAffine(shape.matrix, x, y)),
      );
    }
    const [, , color, object, pixels] = now;
    if (color.kind !== 'color' || object.kind !== 'object' || !object.at) {
      throw new Error('looked for otherwise');
    }
    stay([[0.7, 0.2]], photo, [[color.x, color.y]]);
    stay([[0.7, 0.2]], photo, [[object.at.x, object.at.y]]);
    expect(pixels.kind).toBe('moved');
  });

  it('taken back, every value is the very one it was', () => {
    const layers = [
      step('layer:image', { placement: BOX }),
      step('layer:text', { text: 'Hi', position: 'free', placement: BOX }),
      step('layer:adjust', {
        mask: 'ellipse',
        maskArea: { x: 0.61, y: 0.13, width: 0.2, height: 0.3 },
      }),
      step('layer:adjust', { mask: 'pixels', maskImage: 'made' }),
      step('layer:lens-flare', { x: 33, y: 71 }),
      step('layer:heal', {
        strokes: [{ erase: false, size: 4, points: [0.61, 0.13, 0.7, 0.2] }],
      }),
      step('layer:gradient', { angle: 30, shape: 'linear' }),
    ];
    const before = photoWith([], layers);
    const there = settle(before, [...canvas, ...layers]);
    const back = settle(there, there.steps.slice(canvas.length));
    for (const [k, { toolId }] of layers.entries()) {
      const tool = getTool(toolId);
      if (!tool) throw new Error(toolId);
      expect(asKept(valuesOf(tool, back.steps[k])), toolId).toEqual(
        asKept(valuesOf(tool, before.steps[k])),
      );
    }
  });
});

describe('cropped to a tenth of its width and given back', () => {
  const [WIDE, HIGH] = [6000, 4000];
  /** What a photo of 24 MP holds after its crop is taken off again. */
  const back = (toolId: string, values: FormValues) => {
    const layer = step(toolId, values);
    const size = { width: WIDE, height: HIGH };
    const photo = photoWith([], [layer]);
    const cut = crop({ x: 0.9, y: 0, width: 0.1, height: 1 });
    const there = settleOn(photo, edit([cut, layer], photo), size);
    return valuesIn(settleOn(there, edit(there.steps.slice(1), there), size));
  };
  const same = (now: Point, was: Point) => {
    near([now.x * WIDE, now.y * HIGH], [was.x * WIDE, was.y * HIGH], 0.1);
  };

  it('a blur’s pins, its path and what is painted on it are where they were', () => {
    const pins = [
      { x: 0.1, y: 0.123456, blur: 0 },
      { x: 0.95, y: 0.5, blur: 80 },
    ];
    const made = back('layer:blur', { method: 'field', pins }).pins as Pin[];
    expect(made.map(({ blur }) => blur)).toEqual([0, 80]);
    for (const [k, pin] of pins.entries()) same(made[k], pin);

    const points = [
      { x: 0.1, y: 0.5, out: { x: 0.12, y: 0.4 } },
      { x: 0.2, y: 0.512345, in: { x: 0.17, y: 0.61 } },
    ];
    const [line] = back('layer:blur', {
      method: 'path',
      path: [{ closed: false, points }],
    }).path as PathData;
    same(line.points[0], points[0]);
    same(line.points[0].out as Point, points[0].out as Point);
    same(line.points[1], points[1]);
    same(line.points[1].in as Point, points[1].in as Point);

    const stroke = {
      erase: false,
      size: 4,
      points: [0.1, 0.123456, 0.2, 0.512345],
      color: '#ffffff',
    };
    const [painted] = back('layer:blur', {
      method: 'depth',
      focusStrokes: [stroke],
    }).focusStrokes as Stroke[];
    for (const at of [0, 2]) {
      same(
        { x: painted.points[at], y: painted.points[at + 1] },
        { x: stroke.points[at], y: stroke.points[at + 1] },
      );
    }
    expect(painted.size).toBeCloseTo(4, 1);
    expect(painted.color).toBe('#ffffff');
  });

  it('the middle of a band, a zone, a spin and a zoom is', () => {
    for (const method of ['tilt-shift', 'iris', 'spin', 'zoom']) {
      const values = back('layer:blur', {
        method,
        centerX: 12.3,
        centerY: 45.6,
      });
      same(
        {
          x: Number(values.centerX) / 100,
          y: Number(values.centerY) / 100,
        },
        { x: 0.123, y: 0.456 },
      );
    }
  });
});

describe('a smart object’s own transform', () => {
  const board = (placement: Placement, source: Rect) => {
    const groupId = 'board';
    const own = step('layer:board', { placement, source }, { groupId });
    const on = step(
      'layer:shape',
      { placement: { x: 0.2, y: 0.3, width: 0.1, height: 0.2, rotation: 0 } },
      { groupId },
    );
    return {
      ...EMPTY,
      steps: [own, on],
      groups: {
        [groupId]: { id: groupId, name: '', enabled: true, board: true },
      },
    } as PhotoDocument;
  };
  /** Where a place of what is on it is drawn, in pixels. */
  const drawn = (photo: PhotoDocument, size: Size, unit: readonly number[]) => {
    const [start] = zoneSpans(photo).layer;
    const [own, on] = photo.steps.slice(start);
    const read = (each: Step) => {
      const tool = getTool(each.toolId);
      if (!tool) throw new Error(each.toolId);
      return valuesOf(tool, each) as { placement: Placement; source: Rect };
    };
    const { placement, source } = read(own);
    const [x, y] = pictureMap(read(on).placement, size)(unit[0], unit[1]);
    return pictureMap(placement, size)(
      (x / size.width - source.x) / source.width,
      (y / size.height - source.y) / source.height,
    );
  };
  it.each(WAYS)('draws what it drew when the photo is $name', ({ canvas }) => {
    for (const placement of [
      { x: 0.5, y: 0.1, width: 0.45, height: 0.5, rotation: 15 },
      { x: 0.5, y: 0.1, width: 0.45, height: 0.5, rotation: 0, flipX: true },
      {
        x: 0.5,
        y: 0.1,
        width: 0.45,
        height: 0.5,
        rotation: 0,
        corners: [0, 0.2, 1, 0, 1, 1, 0.1, 0.9],
      },
    ]) {
      const before = board(placement, {
        x: 0.1,
        y: 0.2,
        width: 0.3,
        height: 0.4,
      });
      const photo = settle(before, [...canvas, ...before.steps]);
      const { size } = mapsOf(photo);
      for (const unit of UNIT) {
        near(
          drawn(photo, size, unit),
          placed(photo, drawn(before, PHOTO, unit)),
          0.05,
        );
      }
    }
  });
});

describe('a direction', () => {
  const vector = (
    { zero, way }: Heading,
    degrees: number,
  ): [number, number] => {
    const turned = ((way === 'clockwise' ? 1 : -1) * degrees * Math.PI) / 180;
    const angle = turned - (zero === 'up' ? Math.PI / 2 : 0);
    return [Math.cos(angle), Math.sin(angle)];
  };
  it.each<Heading>([
    { zero: 'right', way: 'counterclockwise' },
    { zero: 'right', way: 'clockwise' },
    { zero: 'up', way: 'clockwise' },
  ])('from the $zero, $way, points where it did', (heading) => {
    for (const range of [
      { min: -180, max: 180 },
      { min: 0, max: 360 },
    ]) {
      for (const degrees of [0, 30, 90, 175]) {
        for (const mirror of [false, true]) {
          for (const by of [0, 1.4, 90, 180, 270]) {
            const next = turnedHeading(
              degrees,
              heading,
              { mirror, degrees: by },
              range,
            );
            expect(next).toBeGreaterThanOrEqual(range.min);
            expect(next).toBeLessThanOrEqual(range.max);
            const [x, y] = vector(heading, degrees);
            const angle = (by * Math.PI) / 180;
            const m: Affine = [
              Math.cos(angle),
              Math.sin(angle),
              -Math.sin(angle),
              Math.cos(angle),
              0,
              0,
            ];
            near(
              vector(heading, next),
              applyAffine(m, mirror ? -x : x, y),
              1e-6,
            );
          }
        }
      }
    }
  });

  it('that is a line or a grid is written within its range', () => {
    const grid: Heading = { zero: 'up', way: 'clockwise', same: 90 };
    const range = { min: 0, max: 90 };
    expect(turnedHeading(30, grid, { mirror: false, degrees: 90 }, range)).toBe(
      30,
    );
    expect(turnedHeading(30, grid, { mirror: true, degrees: 0 }, range)).toBe(
      60,
    );
  });
});

type Shape = AreaShape['kind'];

const some = (shape: AreaShape): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** One of every kind a selection is made of: a new kind belongs here, and in `spots`. */
const SHAPES: { [Kind in Shape]: Extract<AreaShape, { kind: Kind }> } = {
  rect: { kind: 'rect', rect: RIGHT_TOP },
  ellipse: { kind: 'ellipse', rect: RIGHT_TOP },
  radial: { kind: 'radial', rect: RIGHT_TOP, feather: 40 },
  linear: { kind: 'linear', line: { x1: 0.6, y1: 0.1, x2: 0.8, y2: 0.4 } },
  lasso: {
    kind: 'lasso',
    path: [
      {
        closed: true,
        points: [
          { x: 0.6, y: 0.1 },
          { x: 0.9, y: 0.2 },
          { x: 0.7, y: 0.4 },
        ],
      },
    ],
  },
  subject: { kind: 'subject' },
  sky: { kind: 'sky' },
  color: { kind: 'color', x: 0.7, y: 0.2, tolerance: 20, contiguous: true },
  layer: { kind: 'layer', id: 'another' },
  range: {
    kind: 'range',
    select: 'reds',
    colors: [],
    fuzziness: 40,
    low: 0,
    high: 100,
  },
  people: { kind: 'people', person: 0, parts: [], box: RIGHT_TOP },
  named: {
    kind: 'named',
    words: 'cup',
    boxes: [
      { x: 0.2, y: 0.3, width: 0.1, height: 0.2 },
      { x: 0.6, y: 0.5, width: 0.2, height: 0.1 },
    ],
  },
  object: {
    kind: 'object',
    rect: RIGHT_TOP,
    at: { x: 0.7, y: 0.2 },
  },
  depth: { kind: 'depth', near: 0, far: 40, feather: 10 },
  focus: { kind: 'focus', range: 50 },
  quick: {
    kind: 'quick',
    strokes: [{ erase: false, size: 4, points: [0.6, 0.1, 0.7, 0.2] }],
  },
  paint: {
    kind: 'paint',
    strokes: [{ erase: false, size: 4, points: [0.6, 0.1, 0.7, 0.2] }],
  },
  pixels: { kind: 'pixels', asset: 'made' },
  channel: { kind: 'channel', channel: 'red' },
  area: {
    kind: 'area',
    area: some({ kind: 'linear', line: { x1: 0.6, y1: 0, x2: 0.8, y2: 1 } }),
  },
  moved: {
    kind: 'moved',
    // Off the photo's left before it was moved: still all of it after a crop.
    area: {
      parts: [
        {
          op: 'add',
          shape: {
            kind: 'paint',
            strokes: [{ erase: false, size: 4, points: [0.1, 0.1, 0.2, 0.2] }],
          },
        },
        { op: 'add', shape: { kind: 'pixels', asset: 'made' } },
      ],
      feather: 1,
      invert: false,
    },
    matrix: [1, 0, 0, 1, 0.5, 0],
  },
  calc: {
    kind: 'calc',
    source: some({ kind: 'pixels', asset: 'made' }),
    onto: some({ kind: 'rect', rect: RIGHT_TOP }),
    blend: 'multiply',
    opacity: 100,
  },
};

const middle = ({ x, y, width, height }: Rect) => [
  x + width / 2,
  y + height / 2,
];

/** Where a shape says it is, 0–1 of the picture; nowhere for what is found by what the picture shows. */
function spots(shape: AreaShape): number[][] {
  switch (shape.kind) {
    case 'rect':
    case 'ellipse':
    case 'radial':
      return UNIT.slice(0, 4).map(([s, t]) => [
        shape.rect.x + s * shape.rect.width,
        shape.rect.y + t * shape.rect.height,
      ]);
    case 'linear':
      return [
        [shape.line.x1, shape.line.y1],
        [shape.line.x2, shape.line.y2],
      ];
    case 'lasso': {
      const points: number[][] = [];
      mapPath(shape.path, (point) => {
        points.push([point.x, point.y]);
        return point;
      });
      return points;
    }
    case 'color':
      return [[shape.x, shape.y]];
    case 'people':
      return shape.box ? [middle(shape.box)] : [];
    case 'object':
      return [
        middle(shape.rect),
        ...(shape.at ? [Object.values(shape.at)] : []),
      ];
    case 'named':
      return shape.boxes.map(middle);
    case 'quick':
    case 'paint':
      return shape.strokes.flatMap(({ points }) => pairs(points));
    case 'pixels':
      return UNIT;
    case 'area':
      return shape.area.parts.flatMap((part) => spots(part.shape));
    case 'moved':
      return shape.area.parts.flatMap((part) =>
        spots(part.shape).map(([x, y]) => [...applyAffine(shape.matrix, x, y)]),
      );
    case 'calc':
      return [shape.source, shape.onto].flatMap((area) =>
        area.parts.flatMap((part) => spots(part.shape)),
      );
    case 'subject':
    case 'sky':
    case 'layer':
    case 'range':
    case 'depth':
    case 'focus':
    case 'channel':
      return [];
  }
}

describe.each(WAYS)('every kind of selection, $name', ({ canvas }) => {
  it.each(Object.values(SHAPES))(
    '$kind is on the same pixels, and back the very one it was',
    (shape) => {
      const before = photoWith([], [], some(shape));
      const photo = settle(before, canvas);
      const [part] = (photo.area as Area).parts;
      const { size } = mapsOf(photo);
      const now = spots(part.shape).map(([x, y]) => [
        x * size.width,
        y * size.height,
      ]);
      for (const [x, y] of spots(shape)) {
        const at = placed(photo, [x * PHOTO.width, y * PHOTO.height]);
        const off = now.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1]));
        expect(Math.min(...off), `${shape.kind} at ${x}, ${y}`).toBeLessThan(
          0.05,
        );
      }
      expect(now).toHaveLength(spots(shape).length);
      const back = settle(photo, []);
      const [again] = (back.area as Area).parts;
      const were = spots(shape);
      expect(again.shape.kind).toBe(shape.kind);
      for (const [k, spot] of spots(again.shape).entries()) {
        near(spot, were[k], 1e-6);
      }
    },
  );
});

describe('what goes with the layers', () => {
  const area: Area = {
    parts: [
      {
        op: 'add',
        shape: {
          kind: 'rect',
          rect: { x: 0.1, y: 0.2, width: 0.3, height: 0.1 },
        },
      },
    ],
    feather: 0,
    invert: false,
  };

  it('is the selection and the saved ones, on the same pixels', () => {
    const photo: PhotoDocument = {
      ...photoWith([], [], area),
      channels: [{ id: 'c', name: 'Door', area }],
    };
    const after = settle(photo, [turn({ rotate: 90 })]);
    expect(after.area).not.toEqual(area);
    expect(after.channels).toEqual([
      { id: 'c', name: 'Door', area: after.area },
    ]);
  });

  it.each([
    ['mirrored', { flipH: true }, ['untwirl', 'push-right', 'push', 'freeze']],
    ['turned', { rotate: 90 }, ['twirl', 'push-left', 'push', 'freeze']],
  ] as const)(
    'is which way a stroke that moves the picture does, %s',
    (_, how, modes) => {
      const strokes = ['twirl', 'push-left', 'push', 'freeze'].map((mode) => ({
        erase: false,
        size: 10,
        points: [0.2, 0.3, 0.4, 0.3],
        mode,
      }));
      const photo = add(EMPTY, 'layer:liquify', { values: { strokes } });
      const after = settle(photo, [turn(how), ...photo.steps]);
      const layer = after.steps.find((each) => each.toolId === 'layer:liquify');
      expect(
        ((layer?.values.strokes ?? []) as Stroke[]).map(({ mode }) => mode),
      ).toEqual(modes);
    },
  );

  it('is the light all of them share, once', () => {
    let photo = add(add(EMPTY, 'layer:shape'), 'layer:shape');
    const boards = photo.steps.filter(({ toolId }) => toolId === 'layer:board');
    for (const { id } of boards) {
      const lit = editStepProps(photo, id, [
        ['layer.styleShadow', true],
        ['layer.styleShadowGlobal', true],
      ]);
      if (lit) photo = settleOn(photo, lit, PHOTO);
    }
    const after = settle(photo, [turn({ rotate: 90 }), ...photo.steps]);
    const angles = boards.map(
      ({ id }) =>
        after.steps.find((each) => each.id === id)?.values.styleShadowAngle,
    );
    expect(angles).toEqual([30, 30]);
    expect(globalLightOf(after).angle).toBe(30);
  });
});

/**
 * Numbers in degrees, or named after a place or a way, that nothing on the
 * canvas moves: each inside the box of its layer, which turns whole, or no
 * direction at all. A new one is marked in its spec (`heading`, `across`,
 * `shift`, `handed`, `copies`) or said here, and why.
 */
const STAYS: Record<string, readonly string[]> = {
  // Of colors.
  hue: ['shift', 'color'],
  'color-grading': ['shadowsHue', 'midtonesHue', 'highlightsHue', 'globalHue'],
  'black-white': ['tintHue'],
  'point-color': ['hue'],
  'hue-saturation': [
    'hue',
    ...['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas'].flatMap(
      (range) =>
        ['Hue', 'From', 'Full', 'Fades', 'To'].map((end) => range + end),
    ),
  ],
  // How much light, how high it is, how far a thing is thrown about in place.
  exposure: ['offset'],
  custom: ['offset'],
  board: [
    'styleBevelAltitude',
    // Of one repeat, as a pattern's.
    'styleStrokePatternX',
    'styleStrokePatternY',
    'stylePatternX',
    'stylePatternY',
  ],
  stylize: ['offset'],
  // Both ways evenly round its middle, which is marked.
  blur: ['spin'],
  // What the lens did, by the photo as it was taken.
  'lens-correction': ['rotate', 'offsetX', 'offsetY'],
  // Of one repeat: a pattern starts at the canvas's corner, and a grid goes
  // on to the right and down, wherever the photo went.
  pattern: ['offsetX', 'offsetY'],
  repeat: ['gapX', 'gapY'],
};

describe('a gradient in a layer’s style', () => {
  it.each([
    ['turned right', { rotate: 90 }, -20, 30],
    ['mirrored', { flipH: true }, -30, 20],
  ] as const)(
    'runs and lies as it did on what is drawn, %s',
    (_, how, x, y) => {
      let photo = add(EMPTY, 'layer:shape');
      const board = photo.steps.find(({ toolId }) => toolId === 'layer:board');
      const set = editStepProps(photo, board?.id ?? '', [
        ['layer.styleGradient', true],
        ['layer.styleGradientX', 30],
        ['layer.styleGradientY', 20],
      ]);
      if (set) photo = settleOn(photo, set, PHOTO);
      const after = settle(photo, [turn(how), ...photo.steps]);
      expect(
        after.steps.find((each) => each.id === board?.id)?.values,
      ).toMatchObject({ styleGradientX: x, styleGradientY: y });
    },
  );
});

describe('every value of every layer', () => {
  it('says whether the canvas moves it', () => {
    const unmarked: string[] = [];
    for (const [kind, spec] of Object.entries(layerSpecs)) {
      if (spec.role !== 'pixel') continue;
      const boxed = Object.values(spec.props).some(
        (prop) => prop.type === 'transform' && !('frame' in prop && prop.frame),
      );
      const schema = layerSchema(spec);
      const downs = new Set(
        Object.values(schema).flatMap((prop) =>
          prop.type === 'number' ? [prop.across?.down, prop.shift?.down] : [],
        ),
      );
      for (const [key, prop] of Object.entries(schema)) {
        if (prop.type !== 'number') continue;
        const directed =
          prop.unit === '°' ||
          /\b(across|down)\b|angle|direction/i.test(prop.label) ||
          /^(x|y|toX|toY|center[XY]|offset[XY]?)$/.test(key);
        if (!directed || boxed) continue;
        const marked =
          prop.heading ||
          prop.handed ||
          prop.across ||
          prop.shift ||
          prop.copies ||
          downs.has(key);
        if (!marked && !STAYS[kind]?.includes(key))
          unmarked.push(`${kind}.${key}`);
      }
    }
    expect(unmarked).toEqual([]);
  });
});
