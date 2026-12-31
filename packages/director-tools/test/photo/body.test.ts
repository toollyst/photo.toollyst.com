import { describe, expect, test } from 'vitest';

import { bodyAt, createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const LEFT = bodyAt(0.3, 0.05, 0.8);
const RIGHT = bodyAt(0.7, 0.1, 0.7);

const steps = (window: ReturnType<typeof createMemoryWindow>) =>
  (window.drafts.get('beach.jpg') ?? window.committed.get('beach.jpg'))
    ?.steps ?? [];

describe('bodies', () => {
  test('get_scene numbers the bodies left to right when asked', async () => {
    const window = createMemoryWindow();
    window.bodies.set('beach.jpg', [RIGHT, LEFT]);
    const { call } = await connectAgent(window);
    expect((await call('get_scene', { photoId: null })).data.bodies).toBe(
      undefined,
    );
    const { data } = await call('get_scene', { photoId: null, bodies: true });
    expect(data.bodies).toHaveLength(2);
    expect(data.bodies[0]).toMatchObject({ body: 1 });
    expect(data.bodies[0].box.x).toBeLessThan(data.bodies[1].box.x);
  });

  test('reshape_body proposes a body layer with the settings, then more of them', async () => {
    const window = createMemoryWindow();
    window.bodies.set('beach.jpg', [LEFT, RIGHT]);
    const { call } = await connectAgent(window);
    const made = await call('reshape_body', {
      photoId: null,
      body: 2,
      set: { waist: -25, legs: 20 },
    });
    expect(made.data).toMatchObject({
      changed: true,
      settings: { waist: -25, legs: 20 },
    });
    const [body] = steps(window).filter((s) => s.toolId === 'layer:body');
    expect(body.values.points).toEqual(RIGHT);
    const more = await call('reshape_body', {
      photoId: null,
      body: 2,
      by: { waist: -20 },
    });
    expect(more.data.settings).toMatchObject({ waist: -45 });
    expect(more.data.note).toMatch(/±30/);
    const { data } = await call('get_scene', { photoId: null, bodies: true });
    expect(data.bodies[1]).toMatchObject({
      stepId: body.id,
      settings: { waist: -45, legs: 20 },
    });
  });

  test('says how many bodies there are when there is no such body', async () => {
    const window = createMemoryWindow();
    window.bodies.set('beach.jpg', [LEFT]);
    const { attempt } = await connectAgent(window);
    const missing = await attempt('reshape_body', {
      photoId: null,
      body: 3,
      set: { waist: -10 },
    });
    expect(missing.result.isError).toBe(true);
    expect(missing.text).toContain('There is no body 3: 1 body was found');
  });

  test('help("bodies") says how words become settings', async () => {
    const { help } = await connectAgent(createMemoryWindow());
    const text = await help('bodies');
    expect(text).toContain('waist −A');
    expect(text).toContain('help("layer:body")');
  });
});
