import type { AnswerJob, AreaAnswer } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addLayer,
  byDepth,
  depthBlurFlow,
  depthFocusFlow,
  depthFocusOf,
  editStepProps,
  type Flow,
  isFlowProblem,
  type PhotoDocument,
} from '../../src';
import { add, after, EMPTY, layered } from '../fixtures';

/*
 * What a blur by depth has in focus: found where a person or an agent
 * points, written as numbers, one edit.
 */

const [WIDE, HIGH] = [60, 40];
/** Someone at 30 in the middle, a wall from 70 to 100 behind. */
const depths = Float32Array.from({ length: WIDE * HIGH }, (_, i) => {
  const [x, y] = [(i % WIDE) / WIDE, Math.floor(i / WIDE) / HIGH];
  return Math.abs(x - 0.5) < 0.15 && y > 0.2 ? 30 : 70 + 30 * (1 - y);
});

/** The window, which says how far things are and notes what it is asked. */
function windowOf() {
  const asked: AnswerJob[] = [];
  return {
    asked,
    answer: async (job: AnswerJob): Promise<AreaAnswer> => {
      asked.push(job);
      return {
        kind: 'depth',
        map: { width: WIDE, height: HIGH, data: depths },
      };
    },
  };
}
const kindsOf = ({ look }: AnswerJob) =>
  (look.jobs ?? look.under ?? []).map(({ layers }) => layers[0]?.kind);

const blur = (values: Record<string, unknown>) => (photo: PhotoDocument) =>
  addLayer(
    { ...photo, selection: { kind: 'output' } },
    { toolId: 'layer:blur', values, name: 'Blur' },
    [],
  );
const made = <R>(photo: PhotoDocument, flow: Flow<R>) => {
  if (isFlowProblem(flow)) throw new Error(flow.problem);
  const edit = flow.make(photo, []);
  if (!edit) throw new Error('nothing was made');
  return { photo: after(photo, edit), edit };
};

describe('a blur by depth put on the photo', () => {
  it('is focused on what is nearest toward the middle, in one edit', async () => {
    const window = windowOf();
    const flow = await depthBlurFlow(EMPTY, blur({ method: 'depth' }), window);
    const { photo, edit } = made(EMPTY, flow);
    expect(photo.steps).toHaveLength(1);
    expect(edit.result).toBe(photo.steps[0].id);
    const { focus, range } = depthFocusOf(photo.steps[0]);
    expect(focus - range).toBeLessThan(30);
    expect(focus + range).toBeGreaterThan(30);
    expect(focus + range).toBeLessThan(70);
    // Asked of the photo itself, for no layer yet.
    expect(window.asked.map(({ ask }) => ask)).toEqual([
      { kind: 'depth', scene: true },
    ]);
  });

  it('made one from another way, too; one focused before keeps that and asks nothing', async () => {
    const window = windowOf();
    const plain = after(EMPTY, blur({ method: 'gaussian', radius: 4 })(EMPTY));
    const id = plain.steps[0].id;
    const { photo } = made(
      plain,
      await depthBlurFlow(plain, byDepth(id), window),
    );
    expect(photo.steps[0].values).toMatchObject({ method: 'depth', radius: 4 });
    expect(depthFocusOf(photo.steps[0]).focus).toBeGreaterThan(20);
    expect(window.asked[0].ask).toEqual({
      kind: 'depth',
      scene: true,
      step: id,
    });

    const set = after(
      EMPTY,
      blur({ method: 'gaussian', focalDepth: 55 })(EMPTY),
    );
    const again = made(
      set,
      await depthBlurFlow(set, byDepth(set.steps[0].id), window),
    );
    expect(depthFocusOf(again.photo.steps[0])).toMatchObject({ focus: 55 });
    expect(window.asked).toHaveLength(1);
  });

  it('is nothing of a photo that changed under it while it was looked at', async () => {
    const flow = await depthBlurFlow(
      EMPTY,
      blur({ method: 'depth' }),
      windowOf(),
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const brighter = add(EMPTY, 'layer:adjust', { values: { brightness: 20 } });
    expect(flow.make(brighter, [])).toBeNull();
    expect(flow.still?.(brighter)).toBe(false);
  });
});

describe('focusing it', () => {
  const start = () => after(EMPTY, blur({ method: 'depth' })(EMPTY));

  it('on a place, as deep as it was; with what was in focus; on what is in a box', async () => {
    const photo = start();
    const id = photo.steps[0].id;
    const window = windowOf();
    const at = { at: { x: 0.5, y: 0.5 } };
    const pressed = made(photo, await depthFocusFlow(photo, id, at, window));
    expect(depthFocusOf(pressed.photo.steps[0])).toEqual({
      focus: 30,
      range: 15,
      fade: 30,
    });
    expect(pressed.edit.result).toEqual({ focus: 30, range: 15, fade: 30 });
    const wall = { at: { x: 0.1, y: 0.95 }, widen: true };
    const both = made(
      pressed.photo,
      await depthFocusFlow(pressed.photo, id, wall, window),
    );
    const { focus, range } = depthFocusOf(both.photo.steps[0]);
    expect(focus - range).toBeCloseTo(15, 6);
    expect(focus + range).toBeGreaterThan(71);
    const box = { box: { x: 0, y: 0, width: 0.2, height: 0.3 } };
    const wide = made(photo, await depthFocusFlow(photo, id, box, window));
    expect(depthFocusOf(wide.photo.steps[0]).focus).toBeGreaterThan(80);
  });

  it('keeps what else was changed on it meanwhile', async () => {
    const photo = start();
    const id = photo.steps[0].id;
    const flow = await depthFocusFlow(photo, id, null, windowOf());
    const stronger = after(
      photo,
      editStepProps(photo, id, [['layer.radius', 6]]),
    );
    const { photo: focused } = made(stronger, flow);
    expect(focused.steps[0].values).toMatchObject({ radius: 6 });
    expect(depthFocusOf(focused.steps[0]).focus).toBeGreaterThan(20);
  });

  it('says nothing for a blur of another way, and where nothing of the photo is', async () => {
    const plain = after(EMPTY, blur({ method: 'lens' })(EMPTY));
    const window = windowOf();
    expect(
      await depthFocusFlow(plain, plain.steps[0].id, null, window),
    ).toEqual({ problem: 'nothing' });
    expect(window.asked).toHaveLength(0);
    const photo = start();
    const past = async (): Promise<AreaAnswer> => ({
      kind: 'depth',
      map: { width: 4, height: 1, data: Float32Array.from([-1, -1, 40, 40]) },
    });
    expect(
      await depthFocusFlow(
        photo,
        photo.steps[0].id,
        { at: { x: 0.1, y: 0.5 } },
        { answer: past },
      ),
    ).toEqual({ problem: 'clear' });
  });

  it('on a layer’s contents asks of what is on that layer alone', async () => {
    const shape = add(add(EMPTY, 'layer:adjust'), 'layer:shape');
    const { photo: on, id } = layered(shape, 'layer:blur', {
      values: { method: 'depth' },
      onSelected: true,
    });
    const step = on.steps.find((each) => each.id === id);
    expect(step?.groupId).toBeTruthy();
    const window = windowOf();
    await depthFocusFlow(on, id, null, window);
    expect(window.asked[0].ask).toEqual({ kind: 'depth', step: id });
    expect(kindsOf(window.asked[0])).toEqual(['shape']);
  });
});
