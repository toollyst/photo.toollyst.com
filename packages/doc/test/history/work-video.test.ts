import { describe, expect, it } from 'vitest';

import {
  documentBetween,
  followedView,
  type PhotoDocument,
  replayFrames,
  replayMoments,
  type Step,
} from '../../src';

const step = (id: string, values: Step['values'] = {}, more = {}): Step => ({
  id,
  toolId: 'layer:shape',
  values,
  enabled: true,
  ...more,
});
const photo = (...steps: Step[]): PhotoDocument => ({
  steps,
  groups: {},
  selection: { kind: 'output' },
});
const edit = (label: string, before: PhotoDocument, after: PhotoDocument) => ({
  id: label,
  label,
  before,
  after,
});

describe('the moments of a history', () => {
  const none = photo();
  const one = photo(step('a'));
  const two = photo(step('a'), step('b'));

  it('are as it began and after each edit that shows, to the photo as it is', () => {
    const renamed = { ...one, selection: { kind: 'source' as const } };
    const moments = replayMoments(
      {
        undo: [
          edit('Add', none, one),
          edit('Pick', one, renamed),
          edit('Add more', renamed, two),
        ],
        redo: [edit('Undone', two, none)],
      },
      two,
    );
    expect(moments.map(({ label }) => label)).toEqual([
      null,
      'Add',
      'Add more',
    ]);
    expect(moments[0].document).toBe(none);
    expect(moments[2].document.steps).toBe(two.steps);
  });

  it('of a photo nothing was done to are the one', () => {
    expect(replayMoments({ undo: [], redo: [] }, two)).toHaveLength(1);
  });
});

describe('the frames of a video', () => {
  const at = (count: number, seconds: number, fps = 30) =>
    replayFrames(count, { seconds, fps });

  it('are as many as its length takes, and end at the last moment, whatever there is of them', () => {
    for (const count of [1, 2, 7, 60, 500, 20_000]) {
      for (const seconds of [1, 5, 30]) {
        const frames = at(count, seconds);
        expect(frames).toHaveLength(seconds * 30);
        expect(frames[0]).toEqual({ from: 0, to: 0, way: 0 });
        const last = frames[frames.length - 1];
        expect(last).toEqual({ from: count - 1, to: count - 1, way: 0 });
        let before = 0;
        for (const { from, to, way } of frames) {
          expect(from + way * (to - from)).toBeGreaterThanOrEqual(
            before - 1e-9,
          );
          before = from + way * (to - from);
        }
      }
    }
  });

  it('show every moment while there are frames for it, each about as long', () => {
    const frames = at(60, 30);
    const shown = new Map<number, number>();
    for (const { to } of frames) shown.set(to, (shown.get(to) ?? 0) + 1);
    expect(shown.size).toBe(60);
    const stays = [...shown].slice(1, -1).map(([, count]) => count);
    expect(Math.max(...stays) - Math.min(...stays)).toBeLessThanOrEqual(1);
  });

  it('go from one to the next over several, and cut when there is no time to', () => {
    expect(at(10, 30).filter(({ way }) => way > 0).length).toBeGreaterThan(100);
    expect(at(5000, 30).every(({ way }) => way === 0)).toBe(true);
  });
});

describe('a photo between two moments', () => {
  const stroke = { size: 2, erase: false, points: [0, 0, 1, 0, 2, 0, 3, 0] };

  it('has the stroke drawn so far, with what it has for each point', () => {
    const pressed = { ...stroke, pressure: [1, 2, 3, 4] };
    const from = photo(step('p', { strokes: [stroke] }));
    const to = photo(step('p', { strokes: [stroke, pressed] }));
    const half = documentBetween(from, to, 0.5);
    expect(half?.steps[0].values.strokes).toEqual([
      stroke,
      { ...pressed, points: [0, 0, 1, 0], pressure: [1, 2] },
    ]);
    const fresh = documentBetween(photo(), from, 0.25);
    expect(fresh?.steps[0].values.strokes).toEqual([
      { ...stroke, points: [0, 0] },
    ]);
  });

  it('has a box moved and a value set so far, and the text it had not', () => {
    const box = (x: number) => ({ x, y: 0, width: 1, height: 1, rotation: 0 });
    const from = photo(step('a', { placement: box(0), blur: 0 }));
    const to = photo(step('a', { placement: box(1), blur: 10 }));
    expect(documentBetween(from, to, 0.5)?.steps[0].values).toMatchObject({
      placement: { x: 0.5 },
      blur: 5,
    });
    const text = (words: string) => photo(step('a', { text: words }));
    expect(documentBetween(text('a'), text('b'), 0.5)).toBeNull();
  });

  it('is none where a layer came, went or was hidden', () => {
    const a = step('a');
    expect(documentBetween(photo(), photo(a), 0.5)).toBeNull();
    expect(documentBetween(photo(a), photo(), 0.5)).toBeNull();
    expect(
      documentBetween(photo(a), photo({ ...a, enabled: false }), 0.5),
    ).toBeNull();
  });
});

describe('where it is looked at from', () => {
  const small = { x: 0.8, y: 0.8, width: 0.1, height: 0.1 };
  const frames = replayFrames(4, { seconds: 20, fps: 30 });
  /** The view of every frame, by where each moment changed. */
  const viewsOf = (
    changed: Parameters<ReturnType<typeof followedView>>[1][],
  ) => {
    const view = followedView(frames);
    return frames.map(({ to }, f) => view(f, changed[to]));
  };

  it('goes to what changed, smoothly and inside the picture, and is all of it at both ends', () => {
    const views = viewsOf([null, small, small, null]);
    const whole = { x: 0, y: 0, width: 1, height: 1 };
    expect(views[0]).toEqual(whole);
    expect(views[views.length - 1]).toMatchObject({ width: 1, height: 1 });
    expect(Math.min(...views.map(({ width }) => width))).toBeCloseTo(0.5, 2);
    views.forEach((view, i) => {
      expect(view.x).toBeGreaterThanOrEqual(0);
      expect(view.x + view.width).toBeLessThanOrEqual(1 + 1e-9);
      const last = views[i - 1];
      if (!last) return;
      for (const key of ['x', 'y', 'width'] as const) {
        expect(Math.abs(view[key] - last[key])).toBeLessThanOrEqual(0.0401);
      }
    });
  });

  it('stays at all of it for what changed all over', () => {
    const all = { x: 0, y: 0, width: 1, height: 1 };
    for (const view of viewsOf([null, all, all, all])) {
      expect(view.width).toBe(1);
    }
  });
});
