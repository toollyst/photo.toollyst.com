import { describe, expect, it } from 'vitest';

import {
  addArtboardBeside,
  addLayer,
  artboardsOf,
  copyArtboards,
  drawArtboard,
  type Edit,
  editStepProps,
  holdArtboards,
  layOutArtboards,
  lockLayers,
  moveArtboards,
  onArtboards,
  orderArtboard,
  type PhotoDocument,
  placedBox,
  removeArtboards,
  setArtboards,
  settleOn,
  showLayers,
  sizeArtboards,
  withArtScaled,
} from '../../src';

const FRAME = { width: 1000, height: 400 };
const BOARDS = [
  { name: 'Front', x: 0, y: 0, width: 400, height: 400 },
  { name: 'Back', x: 500, y: 0, width: 400, height: 400 },
];

const done = <R>(photo: PhotoDocument, edit: Edit<R> | null) => {
  if (!edit) throw new Error('nothing to do');
  return settleOn(photo, edit, FRAME);
};

/** A shape in pixels on a layer of its own. */
function put(photo: PhotoDocument, name: string, [x, y, w, h]: number[]) {
  const edit = addLayer(
    { ...photo, selection: { kind: 'output' } },
    {
      toolId: 'layer:shape',
      name,
      values: {
        placement: {
          x: x / FRAME.width,
          y: y / FRAME.height,
          width: w / FRAME.width,
          height: h / FRAME.height,
          rotation: 0,
        },
      },
    },
    [],
  );
  if (!edit) throw new Error('nothing was put');
  return { photo: done(photo, edit), id: edit.result };
}

const at = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  const box = step && placedBox(step)?.box;
  return box && Math.round(box.x * FRAME.width);
};

/** All of its box, in pixels. */
const boxAt = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  const box = step && placedBox(step)?.box;
  return (
    box &&
    [
      box.x * FRAME.width,
      box.y * FRAME.height,
      box.width * FRAME.width,
      box.height * FRAME.height,
    ].map(Math.round)
  );
};

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

/** Two pages, a thing on each, one across both, one hidden and one locked on the first. */
function design() {
  let photo = done(EMPTY, setArtboards(EMPTY, BOARDS));
  const ids: Record<string, string> = {};
  for (const [name, box] of [
    ['behind', [0, 0, 900, 400]],
    ['front', [100, 100, 100, 100]],
    ['back', [600, 100, 100, 100]],
    ['hidden', [20, 20, 50, 50]],
    ['locked', [300, 300, 50, 50]],
  ] as const) {
    const made = put(photo, name, [...box]);
    photo = made.photo;
    ids[name] = made.id;
  }
  photo = done(photo, showLayers(photo, [ids.hidden]));
  photo = done(photo, lockLayers(photo, [ids.locked]));
  return { photo, ids };
}

describe('pages with what is on them', () => {
  const { photo, ids } = design();
  const groupOf = (id: string) =>
    photo.steps.find((step) => step.id === id)?.groupId ?? '';

  it('is what lies mostly on one, shown or not, locked or not', () => {
    const [front, back] = onArtboards(photo, FRAME);
    expect(new Set(front)).toEqual(
      new Set([ids.front, ids.hidden, ids.locked].map(groupOf)),
    );
    expect(back).toEqual([groupOf(ids.back)]);
  });

  it('goes with its page, and nothing else does', () => {
    const edit = moveArtboards(photo, FRAME, [0], { x: 30.4, y: 0 });
    const after = done(photo, edit);
    expect(artboardsOf(after)?.boards.map(({ x }) => x)).toEqual([30, 500]);
    expect(
      ['behind', 'front', 'back', 'hidden', 'locked'].map((name) =>
        at(after, ids[name]),
      ),
    ).toEqual([0, 130, 600, 50, 330]);
    const bare = done(
      photo,
      moveArtboards(photo, FRAME, [0], { x: 30, y: 0 }, { art: false }),
    );
    expect(at(bare, ids.front)).toBe(100);
  });

  it('is copied with it, hidden and locked as it was', () => {
    const edit = copyArtboards(photo, FRAME, [0], { x: 500, y: 0 });
    const after = done(photo, edit);
    expect(edit?.result.boards).toEqual([2]);
    expect(edit?.result.layers).toHaveLength(3);
    expect(artboardsOf(after)?.boards[2]).toMatchObject({
      name: 'Artboard 3',
      x: 500,
      width: 400,
    });
    expect(after.steps.length).toBeGreaterThan(photo.steps.length);
    // What is there stays, its copies are 500 px away.
    expect(at(after, ids.front)).toBe(100);
    const old = new Set(photo.steps.map(({ id }) => id));
    const copies = after.steps.filter(
      (step) => !old.has(step.id) && step.toolId === 'layer:shape',
    );
    expect(copies.map(({ id }) => at(after, id)).sort()).toEqual([
      520, 600, 800,
    ]);
    const state = (of: PhotoDocument, list: typeof copies) =>
      list
        .map((step) => {
          const group = of.groups[step.groupId ?? ''];
          return [
            step.enabled && group?.enabled !== false,
            !!(step.locked || group?.locked),
          ].join();
        })
        .sort();
    expect(state(after, copies)).toEqual(
      state(
        photo,
        photo.steps.filter(({ id }) =>
          [ids.front, ids.hidden, ids.locked].includes(id),
        ),
      ),
    );
  });

  it('is laid out in rows with them, in their order', () => {
    const after = done(
      photo,
      layOutArtboards(photo, FRAME, { columns: 1, gap: 50 }),
    );
    expect(artboardsOf(after)?.boards.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [0, 450],
    ]);
    expect(at(after, ids.back)).toBe(100);
  });
});

describe('pages alone', () => {
  const photo = done(EMPTY, setArtboards(EMPTY, BOARDS));
  const places = (of: PhotoDocument) =>
    artboardsOf(of)?.boards.map(({ x, y, width, height }) => [
      x,
      y,
      width,
      height,
    ]);

  it('are added beside one, past those that are there, and drawn', () => {
    const beside = addArtboardBeside(photo, FRAME, 0, 'right', 100);
    // The second is there: past it.
    expect(places(done(photo, beside))?.[2]).toEqual([1000, 0, 400, 400]);
    expect(beside?.result).toBe(2);
    const above = addArtboardBeside(photo, FRAME, 1, 'up', 40);
    expect(places(done(photo, above))?.[2]).toEqual([500, -440, 400, 400]);
    // Without pages the canvas is the first.
    const first = done(EMPTY, addArtboardBeside(EMPTY, FRAME, 0, 'down', 100));
    expect(places(first)).toEqual([
      [0, 0, 1000, 400],
      [0, 500, 1000, 400],
    ]);
    const drawn = done(
      EMPTY,
      drawArtboard(EMPTY, { x: 10.4, y: 20.6, width: 99.8, height: 50 }),
    );
    expect(places(drawn)).toEqual([[10, 21, 100, 50]]);
  });

  it('are taken away together', () => {
    expect(places(done(photo, removeArtboards(photo, [0])))).toEqual([
      [500, 0, 400, 400],
    ]);
    expect(places(done(photo, removeArtboards(photo, [0, 1])))).toBeUndefined();
  });

  it('have the canvas grow round them, what is on it where it was', () => {
    const moved = done(
      photo,
      moveArtboards(photo, FRAME, [0], { x: -120, y: -30 }),
    );
    const edit = holdArtboards(moved, FRAME);
    expect(edit?.result).toEqual({ width: 1120, height: 430 });
    const after = done(moved, edit);
    expect(artboardsOf(after)?.boards.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [620, 30],
    ]);
    expect(holdArtboards(photo, FRAME)).toBeNull();
  });

  it('made twice as large, all on it is: places, lines, locked or not; what is on the others or across them stays', () => {
    const { photo, ids } = design();
    const start = done(
      photo,
      editStepProps(photo, ids.front, [['layer.strokeWidth', 2]]),
    );
    const larger = done(
      start,
      withArtScaled(start, FRAME, (now) =>
        sizeArtboards(now, [0], { width: 800, height: 800 }),
      ),
    );
    expect(boxAt(larger, ids.front)).toEqual([200, 200, 200, 200]);
    expect(boxAt(larger, ids.locked)).toEqual([600, 600, 100, 100]);
    expect(larger.steps.find(({ id }) => id === ids.locked)?.locked).toBe(
      photo.steps.find(({ id }) => id === ids.locked)?.locked,
    );
    expect(boxAt(larger, ids.back)).toEqual([600, 100, 100, 100]);
    expect(boxAt(larger, ids.behind)).toEqual([0, 0, 900, 400]);
    const front = larger.steps.find(({ id }) => id === ids.front);
    expect(front?.values.strokeWidth).toBeCloseTo(4, 6);
    // Wider alone: as large as it was, in the middle; nothing is stretched.
    const wide = done(
      start,
      withArtScaled(start, FRAME, (now) =>
        sizeArtboards(now, [0], { width: 600 }),
      ),
    );
    expect(boxAt(wide, ids.front)).toEqual([200, 100, 100, 100]);
  });

  it('are sized together, and change places', () => {
    const sized = done(photo, sizeArtboards(photo, [0, 1], { width: 300 }));
    expect(artboardsOf(sized)?.boards.map(({ width }) => width)).toEqual([
      300, 300,
    ]);
    const turned = done(photo, orderArtboard(photo, 1, 0));
    expect(artboardsOf(turned)?.boards.map(({ name }) => name)).toEqual([
      'Back',
      'Front',
    ]);
  });
});
