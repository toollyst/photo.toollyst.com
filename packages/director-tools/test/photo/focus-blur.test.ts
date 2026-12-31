import type { JsonValue } from '@photo/director-mcp';
import type { AnswerJob, AreaAnswer } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

/*
 * A blur by depth as an agent focuses it: on a place, a box or the subject,
 * as a person's press does (doc's depthFocusFlow), and what it is told when
 * it is not focused or its model is not here.
 */

const [WIDE, HIGH] = [60, 40];
/** Someone 30 deep in the middle, a wall behind from 70 to 100. */
const depth = async (_job: AnswerJob): Promise<AreaAnswer> => ({
  kind: 'depth',
  map: {
    width: WIDE,
    height: HIGH,
    data: Float32Array.from({ length: WIDE * HIGH }, (_, i) => {
      const [x, y] = [(i % WIDE) / WIDE, Math.floor(i / WIDE) / HIGH];
      return Math.abs(x - 0.5) < 0.15 && y > 0.2 ? 30 : 70 + 30 * (1 - y);
    }),
  },
});

function windowOf() {
  const window = createMemoryWindow(['a.jpg']);
  window.answers = depth;
  window.modelItems_ = [
    {
      item: 'depth',
      name: 'Depth',
      does: 'How far things are',
      features: ['Blur by depth'],
      model: 'Depth Anything V2',
      license: 'Apache-2.0',
      bytes: 99_000_000,
      onDevice: true,
      update: false,
    },
  ];
  return window;
}

const NOTE = /focus_blur/;

describe('a blur by depth', () => {
  test('put on with nothing in focus says what focuses it; with it, and any other blur, nothing', async () => {
    const { call } = await connectAgent(windowOf(), 'auto');
    const add = async (values: Record<string, string | number>) =>
      (await call('add_layer', { toolId: 'layer:blur', values })).data;
    const made = await add({ method: 'depth' });
    expect(made.note).toMatch(NOTE);
    expect((await add({ method: 'depth', focalDepth: 40 })).note).toBe(
      undefined,
    );
    const lens = await add({ method: 'lens' });
    expect(lens.note).toBeUndefined();
    const { data } = await call('set_values', {
      stepId: lens.stepId,
      values: { method: 'depth' },
      props: null,
    });
    expect(data.note).toMatch(NOTE);
    const stronger = await call('set_values', {
      stepId: lens.stepId,
      values: { radius: 4 },
      props: null,
    });
    expect(stronger.data.note).toBeUndefined();
  });

  test('is focused on a place, wider, on a box, or on the subject, one change each', async () => {
    const window = windowOf();
    const { call } = await connectAgent(window, 'auto');
    const { data } = await call('add_layer', {
      toolId: 'layer:blur',
      values: { method: 'depth' },
    });
    const focus = async (on: Record<string, JsonValue>) =>
      (await call('focus_blur', { stepId: data.stepId, ...on })).data;
    expect(await focus({ at: { x: 0.5, y: 0.6 } })).toMatchObject({
      changed: true,
      did: 'Focus',
      focalDepth: 30,
      depthRange: 15,
      depthFade: 30,
    });
    expect(window.committed.get('a.jpg')?.steps[0].values).toMatchObject({
      focalDepth: 30,
    });
    const wide = await focus({ at: { x: 0.1, y: 0.95 }, widen: true });
    expect(Number(wide.focalDepth) + Number(wide.depthRange)).toBeGreaterThan(
      71,
    );
    const wall = await focus({
      box: { x: 0, y: 0, width: 0.2, height: 0.3 },
    });
    expect(Number(wall.focalDepth)).toBeGreaterThan(80);
    const subject = await focus({});
    expect(Number(subject.focalDepth)).toBeLessThan(45);
    expect(window.taken).toHaveLength(5);
  });

  test('a layer that is none is refused, saying how it is made one', async () => {
    const { call, attempt } = await connectAgent(windowOf(), 'auto');
    const { data } = await call('add_layer', {
      toolId: 'layer:blur',
      values: { method: 'lens' },
    });
    const refused = await attempt('focus_blur', { stepId: data.stepId });
    expect(refused.result.isError).toBe(true);
    expect(refused.text).toMatch(/"method":"depth"/);
  });

  test('without its model a script is told it is downloading, and nothing changes', async () => {
    const window = windowOf();
    window.modelItems_ = window.modelItems_.map((each) => ({
      ...each,
      onDevice: false,
    }));
    const { call, attempt } = await connectAgent(window, 'auto');
    const { data } = await call('add_layer', {
      toolId: 'layer:blur',
      values: { method: 'depth' },
    });
    const told = await attempt('run', {
      code: `return photo.focusBlur({ stepId: ${JSON.stringify(data.stepId)} })`,
    });
    expect(told.text).toMatch(/downloading now\. Nothing was focused/);
    expect(window.taken).toHaveLength(1);
    // It came: a call of its own goes on.
    const { data: made } = await call('focus_blur', { stepId: data.stepId });
    expect(made.changed).toBe(true);
  });
});
