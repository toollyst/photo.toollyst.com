import type { AreaJob } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  canvasSize,
  EXPAND_WORDS,
  type GenerateJob,
  generateBackgroundFlow,
  generativeExpandFlow,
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

  it('shows the model the reference photos given, each once and at most four, keeping none on the layer', async () => {
    const { ports, asked } = portsFor();
    const { edit, now } = await fill(
      EMPTY,
      {
        prompt: 'a kite like this',
        seed: 1,
        references: ['p-1', 'p-2', 'p-1', '', 'p-3', 'p-4', 'p-5'],
      },
      ports,
    );
    expect(asked[0].references).toEqual(['p-1', 'p-2', 'p-3', 'p-4']);
    const step = now.steps.find((each) => each.id === edit?.result);
    expect(JSON.stringify(step?.values)).not.toContain('p-1');
    // More variations: given again.
    const more = portsFor(['v-3']);
    await fill(
      now,
      { prompt: '', seed: 2, stepId: edit?.result, references: ['p-2'] },
      more.ports,
    );
    expect(more.asked[0].references).toEqual(['p-2']);
    // None given: none asked.
    const plain = portsFor();
    await fill(EMPTY, { prompt: 'x', seed: 1 }, plain.ports);
    expect(plain.asked[0]).not.toHaveProperty('references');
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

describe('generative expand', () => {
  const frame = { width: 1000, height: 500 };

  it('grows the canvas and fills the new space with a Generated layer on top, one undo', async () => {
    const { ports, asked } = portsFor(['v-1']);
    const flow = await generativeExpandFlow(
      EMPTY,
      { prompt: '', seed: 3, width: 1400, height: 500, anchor: 'left' },
      ports,
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(EMPTY, []);
    expect(edit?.label).toBe('Generative Expand');
    const now = after(EMPTY, edit);
    expect(canvasSize(now, frame)).toEqual({ width: 1400, height: 500 });
    // The model sees the grown canvas, asked to continue it when given no words.
    expect(asked[0].prompt).toBe(EXPAND_WORDS);
    expect(
      asked[0].under.steps.some((each) => each.toolId === 'layer:canvas'),
    ).toBe(true);
    const step = now.steps.find((each) => each.id === edit?.result);
    expect(step?.toolId).toBe('layer:generated');
    // Masked to all but the picture, which sits at the left, pulled in on its right.
    expect(step?.values).toMatchObject({
      mask: 'rect',
      maskInvert: true,
      prompt: EXPAND_WORDS,
    });
    const rect = step?.values.maskArea as { x: number; width: number };
    expect(rect.x).toBe(0);
    expect(rect.width).toBeLessThan(1000 / 1400);
    expect(rect.width).toBeGreaterThan(0.6);
    expect(now.area).toBeUndefined();
    expect(flow.assets).toEqual(['v-1']);
  });

  it('takes the words and reference photos given', async () => {
    const { ports, asked } = portsFor();
    await generativeExpandFlow(
      EMPTY,
      {
        prompt: ' a beach ',
        seed: 1,
        width: 1000,
        height: 800,
        references: ['p-1'],
      },
      ports,
    );
    expect(asked[0].prompt).toBe('a beach');
    expect(asked[0].references).toEqual(['p-1']);
  });

  it('has nothing to do when the canvas does not grow', async () => {
    const { ports, asked } = portsFor();
    for (const size of [frame, { width: 800, height: 500 }]) {
      expect(
        await generativeExpandFlow(
          EMPTY,
          { prompt: '', seed: 1, ...size },
          ports,
        ),
      ).toEqual({ problem: 'nothing' });
    }
    expect(asked).toEqual([]);
  });
});

describe('generate background', () => {
  it('makes all but the subject anew, masked to it, the selection there was let go', async () => {
    const photo = selected(EMPTY);
    const { ports, asked } = portsFor(['v-1']);
    const flow = await generateBackgroundFlow(
      photo,
      { prompt: 'a beach', seed: 5, references: ['p-1'] },
      ports,
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(asked[0].references).toEqual(['p-1']);
    // The model is shown where: the subject, inverted.
    expect(asked[0].mask).toMatchObject({
      invert: true,
      parts: [{ shape: { kind: 'subject' } }],
    });
    const edit = flow.make(photo, []);
    expect(edit?.label).toBe('Generate Background');
    const now = after(photo, edit);
    expect(now.area).toBeUndefined();
    const step = now.steps.find((each) => each.id === edit?.result);
    expect(step?.toolId).toBe('layer:generated');
    // Drawn by the window as pixels, the inversion in them.
    expect(step?.values).toMatchObject({
      prompt: 'a beach',
      mask: 'pixels',
      maskImage: 'mask-asset',
    });
    expect(flow.assets).toEqual(['v-1', 'mask-asset']);
  });
});
