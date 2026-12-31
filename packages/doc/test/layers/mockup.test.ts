import {
  type Affine,
  type AnswerJob,
  type AreaAnswer,
  type AreaJob,
  applyAffine,
  applyHomography,
  onLaid,
  type PathData,
  type Placement,
  placementAffine,
  type Rect,
  type Size,
  type Surface,
  squareToQuad,
  surfaceNumbers,
  surfaceOf,
  warpPoint,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  canvasChange,
  cropToRect,
  isFlowProblem,
  type LayWhere,
  layFlow,
  layOn,
  makeMockup,
  mockupOf,
  type PhotoDocument,
  setLaid,
  setMockup,
  settleOn,
  straightenTo,
  takeOffFace,
  turnPhoto,
} from '../../src';
import { pixelMap } from '../../src/canvas/reframe';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 400, height: 200 };
/** A rectangle drawn at x 100–200, y 50–150, on a layer of its own. */
function art(): { photo: PhotoDocument; groupId: string } {
  const { photo, id } = layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.25, y: 0.25, width: 0.25, height: 0.5, rotation: 0 },
    },
  });
  const groupId = photo.steps.find((step) => step.id === id)?.groupId;
  if (!groupId) throw new Error('no layer');
  return { photo, groupId };
}

const CORNERS = [0.55, 0.2, 0.9, 0.25, 0.85, 0.8, 0.6, 0.75];

describe('mockup', () => {
  it('puts a layer’s art on the corners, multiplied and bent by what is under', () => {
    const { photo, groupId } = art();
    const edit = makeMockup(photo, groupId, CORNERS, FRAME);
    const done = after(photo, edit);
    const outer = edit?.result ?? '';
    // The art's layer in a new one, that multiplies.
    expect(done.groups[groupId].parent).toBe(outer);
    const [outerOwn, artOwn, shape, folds] = done.steps;
    expect(outerOwn).toMatchObject({ toolId: BOARD_TOOL, groupId: outer });
    expect(outerOwn.values.blend).toBe('multiply');
    // The art's layer shows only its art, bent onto the corners.
    expect(artOwn.groupId).toBe(groupId);
    expect(artOwn.values.source).toEqual({
      x: 0.25,
      y: 0.25,
      width: 0.25,
      height: 0.5,
    });
    expect(artOwn.values.placement).toHaveProperty('corners');
    expect(shape.toolId).toBe('layer:shape');
    // The folds: a Displace over it, by the picture under it.
    expect(folds).toMatchObject({ toolId: 'layer:displace', groupId: outer });
    expect(folds.values).toMatchObject({
      from: 'under',
      centered: true,
      horizontal: 10,
      vertical: 10,
    });
    expect(edit?.label).toBe('Mockup');
  });

  it('is nothing for what is not a layer, a locked one, a moved one, or corners that cross', () => {
    const { photo, groupId } = art();
    expect(makeMockup(photo, 'nothing', CORNERS, FRAME)).toBeNull();
    const crossed = [0.55, 0.2, 0.85, 0.8, 0.9, 0.25, 0.6, 0.75];
    expect(makeMockup(photo, groupId, crossed, FRAME)).toBeNull();
    const locked = {
      ...photo,
      groups: {
        ...photo.groups,
        [groupId]: { ...photo.groups[groupId], locked: true },
      },
    };
    expect(makeMockup(locked, groupId, CORNERS, FRAME)).toBeNull();
    const done = after(photo, makeMockup(photo, groupId, CORNERS, FRAME));
    expect(makeMockup(done, groupId, CORNERS, FRAME)).toBeNull();
  });
});

const FLAT = surfaceOf(
  [0.5, 0.2, 0.9, 0.25, 0.9, 0.85, 0.5, 0.9],
  FRAME,
) as Surface;
const ROUND = surfaceOf(
  [0.5, 0.2, 0.9, 0.2, 0.86, 0.8, 0.54, 0.8, 0.7, 0.26, 0.7, 0.9],
  FRAME,
) as Surface;

const own = (photo: PhotoDocument, id: string) => {
  const found = mockupOf(photo, id);
  if (!found) throw new Error('no mockup');
  return found;
};

/** Where places of the art are drawn, in pixels. */
function drawnAt(photo: PhotoDocument, id: string, frame: Size): number[] {
  const { values } = own(photo, id).own;
  const placement = values.placement as Placement;
  const [a, b, c, d, e, f] = placementAffine(placement, frame);
  const quad = placement.corners && squareToQuad(placement.corners);
  return [0, 0.5, 1].flatMap((v) =>
    [0, 0.5, 1].flatMap((u) => {
      let [x, y] = placement.warp ? warpPoint(placement.warp, u, v) : [u, v];
      if (quad) {
        const w = quad[6] * x + quad[7] * y + quad[8];
        [x, y] = [
          (quad[0] * x + quad[1] * y + quad[2]) / w,
          (quad[3] * x + quad[4] * y + quad[5]) / w,
        ];
      }
      return [a * x + c * y + e, b * x + d * y + f];
    }),
  );
}
const closeTo = (a: number[], b: number[], by = 0.05) => {
  expect(a).toHaveLength(b.length);
  for (const [i, n] of a.entries()) expect(Math.abs(n - b[i])).toBeLessThan(by);
};

describe('art on a face', () => {
  it.each([
    ['flat', FLAT],
    ['round', ROUND],
  ])(
    '%s: lies upright in its middle, seen on it alone, and slides',
    (_, face) => {
      const { photo, groupId } = art();
      const done = after(photo, layOn(photo, [groupId], { face }, FRAME));
      const { id, laid, outer, folds } = own(done, groupId);
      expect(own(done, id).id).toBe(id);
      expect(laid).toMatchObject({ u: 0.5, v: 0.5, turn: 0 });
      // The art is square; on the face it is still.
      expect(laid.aspect).toBeCloseTo(1, 3);
      expect(outer.values).toMatchObject({ mask: 'path', blend: 'multiply' });
      expect(folds?.values.horizontal).toBe(0);
      const { corners, warp } = own(done, id).own.values.placement as Placement;
      expect([!!corners, !!warp]).toEqual([face === FLAT, face === ROUND]);
      const before = drawnAt(done, id, FRAME);
      const slid = after(done, setLaid(done, id, { u: 0.6 }, FRAME));
      const now = drawnAt(slid, id, FRAME);
      expect(now[8] - before[8]).toBeGreaterThan(5);
      closeTo(
        drawnAt(after(slid, setLaid(slid, id, { u: 0.5 }, FRAME)), id, FRAME),
        before,
      );
      // The other kind of face takes it over whole.
      const other = face === FLAT ? ROUND : FLAT;
      const over = after(
        done,
        setLaid(done, id, { face: surfaceNumbers(other) }, FRAME),
      );
      const fresh = after(
        photo,
        layOn(photo, [groupId], { face: other, at: own(over, id).laid }, FRAME),
      );
      closeTo(drawnAt(over, id, FRAME), drawnAt(fresh, groupId, FRAME));
      expect(own(over, id).outer.values.maskPath).toEqual(
        own(fresh, groupId).outer.values.maskPath,
      );
    },
  );

  it.each([
    ['flat', FLAT],
    ['round', ROUND],
  ])(
    '%s: goes on from there after a crop and a mirror of the photo',
    (_, face) => {
      const { photo, groupId } = art();
      const done = after(photo, layOn(photo, [groupId], { face }, FRAME));
      const cropped = settleOn(
        done,
        cropToRect(
          done,
          FRAME,
          { x: 0.25, y: 0, width: 0.75, height: 1 },
          [],
        ) as never,
        FRAME,
      );
      const small = { width: 300, height: 200 };
      const flipped = settleOn(
        cropped,
        turnPhoto(cropped, 'flip-horizontal') as never,
        FRAME,
      );
      for (const now of [cropped, flipped]) {
        const { laid } = own(now, groupId);
        const was = drawnAt(now, groupId, small);
        expect(laid.face).not.toEqual(own(done, groupId).laid.face);
        // What is laid anew on the face there is, is where the art is.
        const moved = after(now, setLaid(now, groupId, { v: 0.6 }, small));
        const back = after(moved, setLaid(moved, groupId, { v: 0.5 }, small));
        closeTo(drawnAt(back, groupId, small), was, 0.2);
      }
    },
  );

  /** Where a point of what is on the art's layer is drawn. */
  const drawnOf = (
    photo: PhotoDocument,
    id: string,
    frame: Size,
    p: number[],
  ) => {
    const { values } = own(photo, id).own;
    const source = values.source as Rect;
    const placement = values.placement as Placement;
    let [x, y] = [
      (p[0] / frame.width - source.x) / source.width,
      (p[1] / frame.height - source.y) / source.height,
    ];
    if (placement.warp) [x, y] = warpPoint(placement.warp, x, y);
    const quad = placement.corners && squareToQuad(placement.corners);
    if (quad) [x, y] = applyHomography(quad, x, y);
    return applyAffine(placementAffine(placement, frame), x, y);
  };

  it.each([
    ['flat', FLAT],
    ['round', ROUND],
  ])('%s: is where it was on the photo, however that is turned', (_, face) => {
    const { photo, groupId } = art();
    const at = { turn: 12, u: 0.45 };
    const done = after(photo, layOn(photo, [groupId], { face, at }, FRAME));
    const turns = {
      right: turnPhoto(done, 'right'),
      left: turnPhoto(done, 'left'),
      mirrored: turnPhoto(done, 'flip-horizontal'),
      upside: turnPhoto(done, 'flip-vertical'),
      leaning: straightenTo(done, { angle: 10 }),
    };
    for (const [name, edit] of Object.entries(turns)) {
      const now = settleOn(done, edit as never, FRAME);
      const how = canvasChange(done, now, FRAME);
      if (!how || how === 'lost') throw new Error(name);
      const went = pixelMap(how);
      for (const p of [
        [110, 60],
        [150, 100],
        [190, 140],
      ]) {
        const was = drawnOf(done, groupId, FRAME, p);
        // By an angle that leans, what is on the layer stays; it leans itself.
        const source = own(now, groupId).own.values.source as Rect;
        const on: Affine =
          name === 'leaning'
            ? [
                1,
                0,
                0,
                1,
                source.x * how.to.width - 100,
                source.y * how.to.height - 50,
              ]
            : went;
        const is = drawnOf(now, groupId, how.to, applyAffine(on, p[0], p[1]));
        const there = applyAffine(went, was[0], was[1]);
        expect(
          Math.hypot(is[0] - there[0], is[1] - there[1]),
          name,
        ).toBeLessThan(0.1);
      }
    }
  });

  it('is drawn whole on a round thing far from where it was, and larger than it', () => {
    const { photo, id } = layered(EMPTY, 'layer:shape', {
      values: {
        placement: { x: 0.01, y: 0.02, width: 0.04, height: 0.04, rotation: 0 },
      },
    });
    const done = after(photo, layOn(photo, [id], { face: ROUND }, FRAME));
    const { laid } = own(done, id);
    const surface = surfaceOf(laid.face, FRAME) as Surface;
    const at = onLaid(laid, surface);
    const places = [0, 0.5, 1].flatMap((v) =>
      [0, 0.5, 1].flatMap((u) => at(u, v)),
    );
    closeTo(drawnAt(done, id, FRAME), places, 0.3);
  });

  it('takes several things, one among others, and a layer moved as one, onto the photo itself', () => {
    const { photo, groupId } = art();
    const more = layered(photo, 'layer:shape', {
      onSelected: true,
      values: {
        placement: { x: 0.1, y: 0.1, width: 0.1, height: 0.1, rotation: 0 },
      },
    });
    const two = { ...more.photo };
    const steps = two.steps.map((step) =>
      step.id === more.id ? { ...step, groupId } : step,
    );
    const both: PhotoDocument = { ...two, steps };
    const one = after(both, layOn(both, [more.id], { face: FLAT }, FRAME));
    const made = own(one, more.id);
    // The other thing stays on its layer; the one laid mixes with the photo.
    expect(made.artId).not.toBe(groupId);
    expect(one.groups[made.id].parent).toBeUndefined();
    expect(mockupOf(one, groupId)).toBeNull();
    const moved: PhotoDocument = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.toolId === BOARD_TOOL
          ? {
              ...step,
              values: {
                ...step.values,
                placement: { x: 0.1, y: 0, width: 1, height: 1, rotation: 5 },
              },
            }
          : step,
      ),
    };
    const laid = after(moved, layOn(moved, [groupId], { face: FLAT }, FRAME));
    // How it was moved stays its own, in the layer that is laid.
    expect(laid.groups[groupId].parent).toBe(own(laid, groupId).artId);
  });

  it('mixes and folds as told, and comes off as it was', () => {
    const { photo, groupId } = art();
    const done = after(photo, layOn(photo, [groupId], { face: ROUND }, FRAME));
    const { id } = own(done, groupId);
    const told = after(
      done,
      setMockup(done, id, { strength: 30, blend: 'screen' }, FRAME),
    );
    expect(own(told, id).folds?.values).toMatchObject({
      horizontal: 30,
      vertical: 30,
    });
    expect(own(told, id).outer.values.blend).toBe('screen');
    expect(setMockup(told, id, { blend: 'screen' }, FRAME)).toBeNull();
    const off = after(told, takeOffFace(told, id));
    expect(off.steps).toEqual(photo.steps);
    expect(off.groups).toEqual(photo.groups);
    expect(off.selection).toEqual({ kind: 'group', groupId });
  });

  it('keeps a mask made by hand when its face is another', () => {
    const { photo, groupId } = art();
    const done = after(photo, layOn(photo, [groupId], { face: FLAT }, FRAME));
    const { outer } = own(done, groupId);
    const maskPath: PathData = [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    ];
    const byHand = {
      ...done,
      steps: done.steps.map((step) =>
        step.id === outer.id
          ? { ...step, values: { ...step.values, maskPath } }
          : step,
      ),
    };
    const next = after(
      byHand,
      setLaid(byHand, groupId, { face: surfaceNumbers(ROUND) }, FRAME),
    );
    expect(own(next, groupId).outer.values.maskPath).toEqual(maskPath);
  });
});

/** A window with a thing in it whose outline is `outline`, on a picture as light as `light`. */
function windowOf(outline: PathData, light: number) {
  const asked: AnswerJob[] = [];
  const box: Rect = { x: 0.5, y: 0.2, width: 0.4, height: 0.6 };
  return {
    asked,
    ports: {
      frame: FRAME,
      combine: async () => [],
      answer: async (job: AnswerJob): Promise<AreaAnswer> => {
        asked.push(job);
        const mask = new Uint8ClampedArray(1);
        return {
          kind: 'object',
          answers: {
            width: 1,
            height: 1,
            view: { x: 0, y: 0, width: 1, height: 1 },
            masks: [mask, mask, mask],
            boxes: [box, box, box],
            first: 'whole',
            takes: ['whole'],
          },
        };
      },
      areaOutline: async (_: AreaJob) => outline,
      pixels: async () => ({
        width: 40,
        height: 20,
        data: new Uint8ClampedArray(40 * 20 * 4)
          .fill(light)
          .map((n, i) => (i % 4 === 3 ? 255 : n)),
      }),
    },
  };
}
const line = (points: [number, number][]): PathData => [
  { closed: true, points: points.map(([x, y]) => ({ x, y })) },
];

describe('laying art on what is in the photo', () => {
  const lay = async (
    photo: PhotoDocument,
    id: string,
    where: LayWhere,
    { ports }: ReturnType<typeof windowOf>,
  ) => {
    const flow = await layFlow(photo, [id], where, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    return after(photo, flow.make(photo, []));
  };
  const at = { x: 0.7, y: 0.5 };
  const SIGN = line([
    [0.5, 0.2],
    [0.9, 0.25],
    [0.9, 0.85],
    [0.5, 0.9],
  ]);

  it('finds the face of the thing pressed on, looked at without the art, and how it mixes by its light', async () => {
    const { photo, groupId } = art();
    for (const [light, blend] of [
      [230, 'multiply'],
      [30, 'screen'],
    ] as const) {
      const window = windowOf(SIGN, light);
      const done = await lay(photo, groupId, { at }, window);
      const { laid, outer, folds } = own(done, groupId);
      closeTo(laid.face, surfaceNumbers(FLAT), 0.01);
      expect(outer.values.blend).toBe(blend);
      expect(folds?.values.horizontal).toBe(0);
      // Nothing of the art is in the picture that is looked at.
      expect(window.asked[0].look.under ?? []).toHaveLength(0);
    }
  });

  it('lays more on a face there is without looking for it, and moves what is laid', async () => {
    const { photo, groupId } = art();
    const window = windowOf(SIGN, 230);
    const done = await lay(photo, groupId, { at }, window);
    const second = layered(done, 'layer:shape', {
      values: {
        placement: { x: 0.1, y: 0.1, width: 0.1, height: 0.3, rotation: 0 },
      },
    });
    const secondId = second.photo.steps.find(({ id }) => id === second.id)
      ?.groupId as string;
    const both = await lay(second.photo, secondId, { at }, window);
    expect(window.asked).toHaveLength(1);
    expect(own(both, secondId).laid.face).toEqual(own(both, groupId).laid.face);
    // Pressed elsewhere, on another thing, the art goes there.
    const other = windowOf(
      line([
        [0.05, 0.1],
        [0.3, 0.1],
        [0.3, 0.8],
        [0.05, 0.8],
      ]),
      230,
    );
    const gone = await lay(both, secondId, { at: { x: 0.2, y: 0.4 } }, other);
    expect(own(gone, secondId).id).toBe(own(both, secondId).id);
    expect(own(gone, secondId).laid.face[0]).toBeCloseTo(0.05, 1);
  });

  it('goes on from a letter pressed on to the sign it is on', async () => {
    const { photo, groupId } = art();
    const { ports } = windowOf(SIGN, 230);
    const LETTER = line([
      [0.68, 0.45],
      [0.71, 0.45],
      [0.71, 0.55],
      [0.68, 0.55],
    ]);
    const window = {
      ...ports,
      answer: async (job: AnswerJob) => {
        const answer = await ports.answer(job);
        if (answer.kind !== 'object') return answer;
        const answers = {
          ...answer.answers,
          first: 'part' as const,
          takes: ['part' as const, 'whole' as const],
        };
        return { ...answer, answers };
      },
      areaOutline: async (job: AreaJob) =>
        JSON.stringify(job).includes('"take":"part"') ? LETTER : SIGN,
    };
    const flow = await layFlow(photo, [groupId], { at }, window);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const done = after(photo, flow.make(photo, []));
    closeTo(own(done, groupId).laid.face, surfaceNumbers(FLAT), 0.01);
  });

  it('puts it in a box where a soft thing was pressed, bent by its folds', async () => {
    const { photo, groupId } = art();
    const blob = line(
      Array.from({ length: 60 }, (_, i): [number, number] => {
        const angle = (i / 60) * 2 * Math.PI;
        const r = 0.7 + 0.2 * Math.sin(angle * 3) + 0.12 * Math.cos(angle * 5);
        return [
          0.7 + 0.2 * r * Math.cos(angle),
          0.5 + 0.4 * r * Math.sin(angle),
        ];
      }),
    );
    const done = await lay(photo, groupId, { at }, windowOf(blob, 200));
    const { laid, folds } = own(done, groupId);
    expect((laid.face[0] + laid.face[2]) / 2).toBeCloseTo(0.7, 2);
    expect(folds?.values.horizontal).toBe(10);
  });

  it('is of the photo as it was: gone when that changed, or when nothing is there', async () => {
    const { photo, groupId } = art();
    const { ports } = windowOf(SIGN, 230);
    const flow = await layFlow(photo, [groupId], { at }, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(
      flow.make({ ...photo, steps: photo.steps.slice(0, 1) }, []),
    ).toBeNull();
    const none = await layFlow(
      photo,
      [groupId],
      { at },
      windowOf([], 230).ports,
    );
    expect(none).toEqual({ problem: 'empty' });
    expect(await layFlow(photo, ['gone'], { at }, ports)).toEqual({
      problem: 'nothing',
    });
    const laid = (await layFlow(
      photo,
      [groupId],
      { selected: true },
      ports,
    )) as object;
    expect(laid).toEqual({ problem: 'empty' });
  });
});
