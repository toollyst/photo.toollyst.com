import { describe, expect, it } from 'vitest';

import {
  changeLiveBlend,
  endLiveBlend,
  liveBlendOf,
  makeLiveBlend,
  type PhotoDocument,
  readDocument,
  savedDocument,
  settle,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 1000 };
const box = (x: number, y: number, w: number) => ({
  x,
  y,
  width: w,
  height: w,
  rotation: 0,
});

/** A red ellipse at the top left and a blue one at the bottom right; their ids. */
function ends() {
  const one = layered(EMPTY, 'layer:shape', {
    values: { shape: 'ellipse', fill: '#ff0000', placement: box(0, 0, 0.1) },
  });
  const two = layered(one.photo, 'layer:shape', {
    values: {
      shape: 'ellipse',
      fill: '#0000ff',
      placement: box(0.8, 0.8, 0.1),
    },
  });
  return { photo: two.photo, from: one.id, to: two.id };
}

const stepsOf = (photo: PhotoDocument, ids: string[]) =>
  ids.map((id) => photo.steps.find((step) => step.id === id));

/** The document with step `id`'s values changed, settled. */
const changed = (
  photo: PhotoDocument,
  id: string,
  values: Record<string, unknown>,
) =>
  settle(photo, {
    steps: photo.steps.map((step) =>
      step.id === id
        ? { ...step, values: { ...step.values, ...values } }
        : step,
    ),
    selection: photo.selection,
  });

describe('live blends', () => {
  it('make their steps again when an end changes', () => {
    const { photo, from, to } = ends();
    const edit = makeLiveBlend(photo, {
      from,
      to,
      spacing: { kind: 'steps', count: 3 },
      frame: FRAME,
    });
    if (!edit) throw new Error('nothing');
    const blended = after(photo, edit);
    const [first, middle] = stepsOf(blended, edit.result);
    expect(middle?.values.fill).toBe('#800080');
    expect(liveBlendOf(blended, middle?.id ?? '')?.steps).toEqual(edit.result);
    // The end turned green: the steps between follow; moved, they ease there.
    const green = changed(blended, to, {
      fill: '#00ff00',
      placement: box(0.4, 0, 0.1),
    });
    const [one, two] = stepsOf(green, edit.result);
    expect(two?.values.fill).toBe('#808000');
    expect(one?.values.placement).toEqual(box(0.1, 0, 0.1));
    expect(first?.id).toBe(one?.id);
  });

  it('change their count, spine and order, and forget an end gone', () => {
    const { photo, from, to } = ends();
    const made = makeLiveBlend(photo, {
      from,
      to,
      spacing: { kind: 'steps', count: 2 },
      frame: FRAME,
    });
    if (!made) throw new Error('nothing');
    let now = after(photo, made);
    const more = changeLiveBlend(
      now,
      from,
      { spacing: { kind: 'steps', count: 5 } },
      FRAME,
    );
    now = after(now, more);
    expect(more?.result).toHaveLength(5);
    expect(more?.result.slice(0, 2)).toEqual(made.result);
    const fewer = changeLiveBlend(
      now,
      from,
      { spacing: { kind: 'steps', count: 1 } },
      FRAME,
    );
    now = after(now, fewer);
    expect(
      now.steps.filter((step) => step.toolId === 'layer:shape'),
    ).toHaveLength(3);
    // Along a spine: a straight path across the middle, hidden.
    const spine = layered(now, 'layer:path', {
      values: {
        path: [
          {
            closed: false,
            points: [
              { x: 0, y: 0.5 },
              { x: 1, y: 0.5 },
            ],
          },
        ],
        placement: { x: 0, y: 0.45, width: 1, height: 0.1, rotation: 0 },
      },
    });
    const along = changeLiveBlend(
      spine.photo,
      from,
      { spine: spine.id },
      FRAME,
    );
    if (!along) throw new Error('nothing');
    now = after(spine.photo, along);
    const [step] = stepsOf(now, along.result);
    const placement = step?.values.placement as ReturnType<typeof box>;
    expect(placement.x + placement.width / 2).toBeCloseTo(0.5, 2);
    expect(placement.y + placement.height / 2).toBeCloseTo(0.5, 2);
    expect(now.steps.find((each) => each.id === spine.id)?.enabled).toBe(false);
    // Reversed: the middle stays the middle.
    const reversed = changeLiveBlend(now, from, { reverse: true }, FRAME);
    expect(liveBlendOf(after(now, reversed), from)?.from).toBe(to);
    // An end gone: the steps stay, the blend is forgotten.
    const gone = settle(now, {
      steps: now.steps.filter((each) => each.id !== to),
      selection: now.selection,
    });
    expect(liveBlendOf(gone, from)).toBeUndefined();
    expect(gone.steps.some((each) => each.id === along.result[0])).toBe(true);
  });

  it('space smoothly by the colors, or by the way', () => {
    const { photo, from, to } = ends();
    const smooth = makeLiveBlend(photo, {
      from,
      to,
      spacing: { kind: 'smooth' },
      frame: FRAME,
    });
    const near = makeLiveBlend(changed(photo, to, { fill: '#ff0000' }), {
      from,
      to,
      spacing: { kind: 'distance', every: 10 },
      frame: FRAME,
    });
    // ~1130 px apart: a step every 4 px (more than a level of red and
    // blue each), no longer stopped at 100; ~1130 px at 100 a step.
    expect(smooth?.result).toHaveLength(283);
    expect(near?.result).toHaveLength(10);
  });

  it('release their steps or expand them, and keep in a saved document', () => {
    const { photo, from, to } = ends();
    const made = makeLiveBlend(photo, {
      from,
      to,
      spacing: { kind: 'steps', count: 2 },
      frame: FRAME,
    });
    const blended = after(photo, made);
    const read = readDocument(savedDocument(blended));
    expect(read.layout?.blends).toEqual(blended.layout?.blends);
    const released = after(blended, endLiveBlend(blended, from, 'release'));
    expect(
      released.steps.filter((step) => step.toolId === 'layer:shape'),
    ).toHaveLength(2);
    expect(released.layout?.blends).toBeUndefined();
    const expanded = after(blended, endLiveBlend(blended, from, 'expand'));
    expect(
      expanded.steps.filter((step) => step.toolId === 'layer:shape'),
    ).toHaveLength(4);
    // Expanded, the steps no longer follow.
    const red = changed(expanded, to, { fill: '#ff0000' });
    expect(stepsOf(red, made?.result ?? [])[0]?.values.fill).not.toBe(
      '#ff0000',
    );
  });
});

describe('how a live blend goes', () => {
  const middles = (photo: PhotoDocument, ids: string[]) =>
    stepsOf(photo, ids).map((step) => {
      const at = step?.values.placement as ReturnType<typeof box>;
      return at.x + at.width / 2;
    });
  /** Two on a level, the second blue and three times as large; so many between. */
  const level = (more: object = {}, count = 9, shape = 'ellipse') => {
    const one = layered(EMPTY, 'layer:shape', {
      values: { shape, fill: '#000000', placement: box(0.05, 0.45, 0.02) },
    });
    const two = layered(one.photo, 'layer:shape', {
      values: { shape, fill: '#0000ff', placement: box(0.85, 0.43, 0.06) },
    });
    const edit = makeLiveBlend(two.photo, {
      from: one.id,
      to: two.id,
      spacing: { kind: 'steps', count },
      frame: FRAME,
      ...more,
    });
    if (!edit) throw new Error('nothing');
    return { ...one, photo: after(two.photo, edit), ids: edit.result, two };
  };
  const gapsOf = (all: number[]) => all.slice(1).map((at, i) => at - all[i]);

  it('gathers at its start, and evenly it is as it always was', () => {
    const { photo, ids } = level({ pace: { place: { start: 100, end: 0 } } });
    const all = [0.06, ...middles(photo, ids), 0.88];
    const gaps = gapsOf(all);
    expect(gaps[0]).toBeLessThan(gaps[9] / 4);
    gaps.slice(1).forEach((gap, i) => {
      expect(gap).toBeGreaterThan(0);
      if (i < 5) expect(gap).toBeGreaterThan(gaps[i]);
    });
    const even = changeLiveBlend(
      photo,
      ids[0],
      { pace: { place: { start: 0, end: 0 } } },
      FRAME,
    );
    if (!even) throw new Error('nothing');
    const back = after(photo, even);
    expect(liveBlendOf(back, ids[0])).not.toHaveProperty('pace');
    const plain = level();
    expect(stepsOf(back, ids).map((step) => step?.values)).toEqual(
      stepsOf(plain.photo, plain.ids).map((step) => step?.values),
    );
  });

  it.each(['place', 'shape', 'color'] as const)('%s goes by itself', (part) => {
    const plain = level();
    const own = level({ pace: { [part]: { start: 60, end: -40 } } });
    const read = ({ photo, ids }: typeof plain) => ({
      place: middles(photo, ids).map((n) => n.toFixed(4)),
      shape: stepsOf(photo, ids).map(
        (step) =>
          (step?.values.placement as ReturnType<typeof box> | undefined)?.width,
      ),
      color: stepsOf(photo, ids).map((step) => step?.values.fill),
    });
    const [was, now] = [read(plain), read(own)];
    for (const each of ['place', 'shape', 'color'] as const) {
      if (each === part) expect(now[each]).not.toEqual(was[each]);
      else expect(now[each]).toEqual(was[each]);
    }
  });

  it('stays when an end moves, its count changes or it is told from the other end', () => {
    const { photo, ids, two } = level({
      pace: { place: { start: 80, end: 0 }, color: { start: 0, end: 50 } },
    });
    const moved = changed(photo, two.id, { placement: box(0.45, 0.43, 0.06) });
    const share = (all: number[], from: number, to: number) =>
      all.map((at) => ((at - from) / (to - from)).toFixed(3));
    expect(share(middles(moved, ids), 0.06, 0.48)).toEqual(
      share(middles(photo, ids), 0.06, 0.88),
    );
    const turned = changeLiveBlend(photo, ids[0], { reverse: true }, FRAME);
    if (!turned) throw new Error('nothing');
    const other = after(photo, turned);
    expect(liveBlendOf(other, ids[0])?.pace).toEqual({
      place: { start: 0, end: 80 },
      color: { start: 50, end: 0 },
    });
    expect(
      middles(other, ids)
        .reverse()
        .map((n) => n.toFixed(4)),
    ).toEqual(middles(photo, ids).map((n) => n.toFixed(4)));
  });

  it.each([
    ['ellipse', 0],
    ['rect', 0],
    ['ellipse', 0.3],
    ['rect', 0.3],
  ])(
    'has even gaps between things of other sizes: %s, %f down',
    (shape, down) => {
      const { photo, ids, id, two } = level({ gaps: true }, 6, shape);
      const tilted = down
        ? changed(photo, two.id, { placement: box(0.85, 0.43 + down, 0.06) })
        : photo;
      const all = stepsOf(tilted, [id, ...ids, two.id]).map((step) => {
        const at = step?.values.placement as ReturnType<typeof box>;
        return {
          x: at.x + at.width / 2,
          y: at.y + at.width / 2,
          half: at.width / 2,
        };
      });
      const [a, b] = [all[0], all[7]];
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const out =
        shape === 'ellipse'
          ? 1
          : 1 / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
      const gaps = all
        .slice(1)
        .map(
          (each, i) =>
            Math.hypot(each.x - all[i].x, each.y - all[i].y) -
            (each.half + all[i].half) * out,
        );
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.001);
    },
  );

  it('has as many as the fastest part of its colors needs, smoothly', () => {
    const smooth = (pace?: object) =>
      level({ spacing: { kind: 'smooth' }, ...(pace ? { pace } : {}) }).ids
        .length;
    // Black to blue over 820 px: how far apart they are says, not their color.
    expect(smooth({ color: { start: 50, end: 0 } })).toBe(smooth());
    expect(smooth({ place: { start: 100, end: 0 } })).toBeGreaterThan(
      smooth() * 1.2,
    );
  });

  it('is kept and read again', () => {
    const { photo, ids } = level({
      gaps: true,
      pace: { place: { start: 100, end: 0 }, shape: { start: 0, end: 0 } },
    });
    const read = readDocument(JSON.parse(JSON.stringify(savedDocument(photo))));
    expect(liveBlendOf(read as PhotoDocument, ids[0])).toMatchObject({
      gaps: true,
      pace: { place: { start: 100, end: 0 } },
    });
  });
});
