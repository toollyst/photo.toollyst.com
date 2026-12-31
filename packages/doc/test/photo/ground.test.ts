import type { AreaAnswer, DepthMap } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  cameraBy,
  EYE_LEVEL,
  groundFlow,
  groundOf,
  isFlowProblem,
  lockLayers,
  metersOf,
  type PhotoDocument,
  placedBounds,
  realSizeFlow,
  setGround,
  sizeTo,
} from '../../src';
import { mapLayout } from '../../src/canvas/layout-moved';
import { add, after, EMPTY, layered } from '../fixtures';

/* How large a picture stands on the ground of the photo (docs/build/items/A-10.md). */

const SIZE = { width: 600, height: 400 };

/** A photo with a person's picture put on it: its head at 0.3 and its feet at 0.8. */
const { photo, id: picture } = layered(
  add(EMPTY, 'layer:adjust'),
  'layer:image',
  {
    values: {
      source: ['person.png'],
      placement: { x: 0.4, y: 0.3, width: 0.2, height: 0.5, rotation: 0 },
    },
  },
);
const layer = photo.steps.find(({ id }) => id === picture)?.groupId ?? '';
const grounded = (horizon: number, camera = EYE_LEVEL, on = photo) =>
  after(on, setGround(on, { horizon, camera }, SIZE));
const boxOf = (of: PhotoDocument) => {
  const box = placedBounds(of, [layer], SIZE);
  if (!box) throw new Error('no box');
  return box;
};

/** A photo's depth: a level ground under a horizon (0–1), endless over it. */
const fieldTo = (horizon: number): DepthMap => {
  const [width, height] = [120, 80];
  return {
    width,
    height,
    data: Float32Array.from({ length: width * height }, (_, i) => {
      const under = (Math.floor(i / width) + 0.5) / height - horizon;
      return 100 * (1 - Math.max(0, under) / (1 - horizon));
    }),
    endless: 100,
  };
};
const answers = (map: DepthMap) => async (): Promise<AreaAnswer> => ({
  kind: 'depth',
  map,
});

/** A body's 33 points: eyes, hips and heels where they are said to be, the rest between. */
const body = (
  x: number,
  eyes: number,
  heels: number,
  hips = (eyes + heels) / 2,
) => {
  const points = Array.from({ length: 33 }, () => [x, hips]);
  for (const k of [2, 5]) points[k] = [x, eyes];
  for (const k of [29, 30]) points[k] = [x, heels];
  return points.flat();
};

describe('the size of a picture on the ground', () => {
  it('is read off where its foot is: as tall as the camera is high when it reaches the horizon', () => {
    const ground = { horizon: 120, camera: 1.6 };
    // Its head on the horizon, wherever it stands.
    expect(
      metersOf(ground, { x: 0, y: 0.3, width: 0.1, height: 0.5 }, SIZE),
    ).toBeCloseTo(1.6);
    expect(
      metersOf(ground, { x: 0, y: 0.3, width: 0.1, height: 0.1 }, SIZE),
    ).toBeCloseTo(1.6);
    // Half as tall as that, and as seen from a drone.
    expect(
      metersOf(ground, { x: 0, y: 0.55, width: 0.1, height: 0.25 }, SIZE),
    ).toBeCloseTo(0.8);
    expect(
      metersOf(
        { ...ground, camera: 40 },
        { x: 0, y: 0.55, width: 0.1, height: 0.25 },
        SIZE,
      ),
    ).toBeCloseTo(20);
    // In the air there is no telling.
    expect(
      metersOf(ground, { x: 0, y: 0, width: 0.1, height: 0.3 }, SIZE),
    ).toBeNull();
  });

  it('is made what it is said to be, its foot where it is, in one edit', () => {
    const on = grounded(120);
    const was = boxOf(on);
    for (const meters of [0.4, 1.7, 3.2]) {
      const edit = sizeTo(on, layer, was, meters, SIZE);
      const now = boxOf(after(on, edit));
      expect(metersOf({ horizon: 120, camera: 1.6 }, now, SIZE)).toBeCloseTo(
        meters,
        5,
      );
      expect(now.y + now.height).toBeCloseTo(was.y + was.height, 9);
      expect(now.x + now.width / 2).toBeCloseTo(was.x + was.width / 2, 9);
      expect(now.width / now.height).toBeCloseTo(was.width / was.height, 9);
      expect(edit?.key).toBeUndefined();
    }
  });

  it('changes nothing when it is so already, is locked, is in the air, or no ground is known', () => {
    const on = grounded(120);
    expect(sizeTo(on, layer, boxOf(on), 1.6, SIZE)).toBeNull();
    expect(sizeTo(on, layer, boxOf(on), 0, SIZE)).toBeNull();
    expect(sizeTo(photo, layer, boxOf(on), 1.7, SIZE)).toBeNull();
    expect(sizeTo(grounded(330), layer, boxOf(on), 1.7, SIZE)).toBeNull();
    const locked = after(on, lockLayers(on, [layer], true));
    expect(sizeTo(locked, layer, boxOf(on), 1.7, SIZE)).toBeNull();
  });

  it('goes by the ground a hand says, a drag one undo, kept within what can be', () => {
    const on = grounded(100, 2);
    expect(groundOf(on)).toEqual({ horizon: 100, camera: 2 });
    const moved = setGround(on, { horizon: 140 }, SIZE);
    expect(moved?.key).toBe('ground:horizon');
    expect(groundOf(after(on, moved))).toEqual({ horizon: 140, camera: 2 });
    expect(setGround(on, { horizon: 100 }, SIZE)).toBeNull();
    expect(setGround(on, { camera: Number.NaN }, SIZE)).toBeNull();
    expect(
      groundOf(after(on, setGround(on, { camera: 0 }, SIZE)))?.camera,
    ).toBe(0.05);
  });

  it('goes where a crop puts the photo, and is gone from one on its side', () => {
    const layout = { ground: { horizon: 100, camera: 2 } };
    expect(mapLayout(layout, [1, 0, 0, 1, -50, -40], SIZE).ground).toEqual({
      horizon: 60,
      camera: 2,
    });
    expect(
      mapLayout(layout, [0.5, 0, 0, 0.5, 0, 0], SIZE).ground?.horizon,
    ).toBe(50);
    expect(mapLayout(layout, [-1, 0, 0, 1, 600, 0], SIZE).ground?.horizon).toBe(
      100,
    );
    expect(
      mapLayout(layout, [0, 1, -1, 0, 400, 0], SIZE).ground,
    ).toBeUndefined();
    expect(
      mapLayout(layout, [1, 0, 0, -1, 0, 400], SIZE).ground,
    ).toBeUndefined();
  });
});

describe('the ground, found', () => {
  const found = async (
    map: DepthMap,
    {
      bodies = [],
      on = photo,
    }: { bodies?: number[][]; on?: PhotoDocument } = {},
  ) => {
    let asked = 0;
    const flow = await groundFlow(on, layer, {
      frame: SIZE,
      answer: answers(map),
      bodies: async () => {
        asked++;
        return bodies;
      },
    });
    if (isFlowProblem(flow)) return { flow, asked };
    const edit = flow.make(on, []);
    return { flow, asked, edit, ground: edit && groundOf(after(on, edit)) };
  };

  it('is by how far things are, the camera at eye level', async () => {
    const { ground, edit } = await found(fieldTo(0.4));
    expect((ground?.horizon ?? 0) / SIZE.height).toBeCloseTo(0.4, 1);
    expect(ground?.camera).toBe(EYE_LEVEL);
    expect(edit?.result).toEqual({ found: true, people: false });
  });

  it('is by who stands there too: how high the horizon crosses them', async () => {
    // Heels at 0.9, as tall as reaches 0.65: the horizon is at twice their height.
    const tall = 0.25;
    const stands = body(0.3, 0.9 - tall * 0.936, 0.9);
    const { ground, edit } = await found(fieldTo(0.4), { bodies: [stands] });
    expect(edit?.result).toEqual({ found: true, people: true });
    expect(ground?.camera).toBeGreaterThan(3.2);
    expect(ground?.camera).toBeLessThan(3.6);
  });

  it('is put at the middle for a hand, and said not to be found, where none is seen', async () => {
    const wall = { width: 4, height: 4, data: new Float32Array(16) };
    const { ground, edit, asked } = await found(wall);
    expect(ground).toEqual({ horizon: 180, camera: EYE_LEVEL });
    expect(edit?.result).toEqual({ found: false, people: false });
    expect(asked).toBe(0);
  });

  it('is found anew over one that was put, and not of a photo that changed under it', async () => {
    const on = grounded(20, 9);
    const { flow, ground } = await found(fieldTo(0.4), { on });
    expect((ground?.horizon ?? 0) / SIZE.height).toBeCloseTo(0.4, 1);
    if (isFlowProblem(flow)) throw new Error('a problem');
    const later = add(EMPTY, 'layer:adjust', { values: { exposure: 40 } });
    expect(
      flow.make(
        {
          ...later,
          groups: { ...photo.groups },
          steps: [...later.steps, ...photo.steps.slice(1)],
        },
        [],
      ),
    ).toBeNull();
    // What is on the layer itself may.
    const moved = after(on, sizeTo(on, layer, boxOf(on), 3, SIZE));
    expect(flow.make(moved, [])).not.toBeNull();
  });
});

describe('how high the camera was, by who stands there', () => {
  const at = (bodies: number[][]) => cameraBy(bodies, 160, SIZE);
  // Drawn at a horizon of 0.4 with the camera at 2.4 m: 1.7 m tall each.
  const tallAt = (foot: number) => ((foot - 0.4) * 1.7) / 2.4;
  const stood = (x: number, foot: number) =>
    body(x, foot - tallAt(foot) * 0.936, foot);

  it('is what most of them say, near or far', () => {
    expect(at([stood(0.2, 0.9)])).toBeCloseTo(2.4, 1);
    expect(at([stood(0.2, 0.9), stood(0.5, 0.7), stood(0.8, 0.6)])).toBeCloseTo(
      2.4,
      1,
    );
    // One child among them doesn't change it.
    expect(
      at([stood(0.2, 0.9), stood(0.5, 0.7), body(0.8, 0.7, 0.8)]),
    ).toBeCloseTo(2.4, 1);
  });

  it('is nothing by one who sits, lies, is cut off or too small', () => {
    expect(at([])).toBeNull();
    expect(at([body(0.5, 0.5, 0.8, 0.72)])).toBeNull();
    const lies = stood(0.5, 0.9);
    for (const k of [2, 5]) lies[k * 2] = 0.1;
    expect(at([lies])).toBeNull();
    expect(at([body(0.5, 0.8, 1.1)])).toBeNull();
    expect(at([body(0.5, 0.49, 0.51)])).toBeNull();
  });
});

describe('a layer said to be so tall', () => {
  const box = { x: 0.4, y: 0.3, width: 0.2, height: 0.5 };
  const asked = (
    said: { meters: number | null; horizon?: number; camera?: number },
    on = photo,
    map = fieldTo(0.4),
  ) =>
    realSizeFlow(on, layer, said, {
      frame: SIZE,
      answer: answers(map),
      bodies: async () => [],
      areaBounds: async () => box,
    });

  it('has its ground found and is made so, in one edit', async () => {
    const flow = await asked({ meters: 1.7 });
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(flow.now.found).toBe(true);
    expect(flow.now.meters).toBeCloseTo(2, 1);
    const edit = flow.make(photo, []);
    const after1 = after(photo, edit);
    expect(edit?.result.meters).toBe(1.7);
    const ground = groundOf(after1);
    expect(ground && metersOf(ground, boxOf(after1), SIZE)).toBeCloseTo(1.7, 3);
    expect(boxOf(after1).y + boxOf(after1).height).toBeCloseTo(0.8, 9);
  });

  it('goes by the ground that is said, or is there, without looking for one', async () => {
    const wall = { width: 4, height: 4, data: new Float32Array(16) };
    const flow = await asked(
      { meters: 1, horizon: 120, camera: 1.6 },
      photo,
      wall,
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(flow.now.meters).toBeCloseTo(1.6, 5);
    const on = grounded(120, 3.2);
    const told = await asked({ meters: null }, on, wall);
    if (isFlowProblem(told)) throw new Error(told.problem);
    expect(told.now).toMatchObject({
      found: true,
      ground: { horizon: 120, camera: 3.2 },
    });
    expect(told.now.meters).toBeCloseTo(3.2, 5);
    // Only told: nothing of the photo changes.
    expect(told.make(on, [])).toBeNull();
  });

  it('is told apart where none is found, or it stands on none', async () => {
    const wall = { width: 4, height: 4, data: new Float32Array(16) };
    const flow = await asked({ meters: null }, photo, wall);
    expect(flow).toMatchObject({ now: { found: false } });
    const high = await asked({ meters: 1.7, horizon: 390 });
    if (isFlowProblem(high)) throw new Error(high.problem);
    expect(high.now.meters).toBeNull();
    // The horizon is put all the same, the layer left as it is.
    const edit = high.make(photo, []);
    expect(edit?.steps).toBe(photo.steps);
    expect(edit?.layout?.ground?.horizon).toBe(390);
  });

  it('is not made of a layer that went elsewhere meanwhile', async () => {
    const flow = await asked({ meters: 1.7 });
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const on = grounded(120);
    expect(
      flow.make(after(on, sizeTo(on, layer, box, 3, SIZE)), []),
    ).toBeNull();
  });
});
