import type { AreaJob } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type GenerateJob,
  generativeFillFlow,
  isFlowProblem,
  type PhotoDocument,
  type PhotoPorts,
  pickVariant,
  selectArea,
} from '../src';
import { after, EMPTY, tools } from './fixtures';

/** A window whose model makes `variants` in a part (0.2–0.6 across), writing down what it was asked. */
function portsFor(made = ['v-1', 'v-2']) {
  const asked: GenerateJob[] = [];
  const ports: Pick<
    PhotoPorts,
    'frame' | 'combine' | 'maskAsset' | 'generate'
  > = {
    frame: { width: 1000, height: 500 },
    combine: async () => [],
    maskAsset: async (_job: AreaJob) => 'mask-asset',
    generate: async (job) => {
      asked.push(job);
      return {
        box: job.box ?? { x: 0.2, y: 0.1, width: 0.4, height: 0.6 },
        variants: made.slice(0, job.count),
      };
    },
  };
  return { ports, asked };
}

const selected = (photo: PhotoDocument) =>
  after(
    photo,
    selectArea(photo, {
      kind: 'rect',
      rect: { x: 0.3, y: 0.2, width: 0.2, height: 0.4 },
    }),
  );

async function fill(
  photo: PhotoDocument,
  input: Parameters<typeof generativeFillFlow>[1],
  ports = portsFor().ports,
) {
  const flow = await generativeFillFlow(photo, input, ports);
  if (isFlowProblem(flow)) throw new Error(flow.problem);
  const edit = flow.make(photo, []);
  return { edit, now: after(photo, edit), assets: flow.assets };
}

describe('generative fill', () => {
  it('fills the selection with a Generated layer masked to it, the selection let go', async () => {
    const photo = selected(EMPTY);
    const { ports, asked } = portsFor();
    const { edit, now, assets } = await fill(
      photo,
      { prompt: 'a red kite', seed: 7, count: 2 },
      ports,
    );
    expect(asked[0]).toMatchObject({ prompt: 'a red kite', count: 2, seed: 7 });
    expect(asked[0].mask).not.toBeNull();
    expect(edit?.label).toBe('Generative Fill');
    expect(now.area).toBeUndefined();
    const step = now.steps.find((each) => each.id === edit?.result);
    expect(step?.toolId).toBe('layer:generated');
    expect(step?.values).toMatchObject({
      prompt: 'a red kite',
      seed: 7,
      variants: ['v-1', 'v-2'],
      variant: 1,
      placement: { x: 0.2, y: 0.1, width: 0.4, height: 0.6, rotation: 0 },
      mask: 'rect',
    });
    expect(now.groups[step?.groupId ?? '']?.name).toBe('a red kite');
    expect(assets).toEqual(['v-1', 'v-2']);
  });

  it('makes a picture from the words alone without a selection', async () => {
    const { ports, asked } = portsFor();
    const { edit, now } = await fill(
      EMPTY,
      { prompt: 'a lighthouse', seed: 1 },
      ports,
    );
    expect(asked[0].mask).toBeNull();
    expect(edit?.label).toBe('Generate Image');
    expect(tools(now)).toContain('layer:generated');
  });

  it('makes more variations of a Generated layer, in its part, without it under', async () => {
    const first = await fill(selected(EMPTY), { prompt: 'a kite', seed: 7 });
    const id = first.edit?.result as string;
    const { ports, asked } = portsFor(['v-3', 'v-4']);
    const { now } = await fill(
      first.now,
      { prompt: '', seed: 9, count: 2, stepId: id },
      ports,
    );
    expect(asked[0].box).toEqual({
      x: 0.2,
      y: 0.1,
      width: 0.4,
      height: 0.6,
      rotation: 0,
    });
    // Its own words when none are given; it is not under itself.
    expect(asked[0].prompt).toBe('a kite');
    expect(asked[0].under.steps.find((each) => each.id === id)?.enabled).toBe(
      false,
    );
    const step = now.steps.find((each) => each.id === id);
    expect(step?.values).toMatchObject({
      variants: ['v-1', 'v-3', 'v-4'],
      variant: 2,
      seed: 9,
    });
    // Another variation picked by hand; one that isn't there, nothing.
    const picked = after(now, pickVariant(now, id, 3));
    expect(picked.steps.find((each) => each.id === id)?.values.variant).toBe(3);
    expect(pickVariant(now, id, 4)).toBeNull();
  });

  it('says so where the app has no generator', async () => {
    const { ports } = portsFor();
    expect(
      await generativeFillFlow(
        EMPTY,
        { prompt: 'x', seed: 1 },
        { ...ports, generate: undefined },
      ),
    ).toEqual({ problem: 'no-generator' });
  });
});
