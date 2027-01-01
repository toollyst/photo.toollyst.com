import type { DustSpeck } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  blemishStep,
  dustFlow,
  dustStep,
  healBlemishes,
  insertStep,
  isFlowProblem,
  type PhotoDocument,
  strokesOf,
} from '../../src';
import { after, EMPTY } from '../fixtures';

const speck = (x: number, takes = 0.1): DustSpeck => ({
  x,
  y: 0.3,
  size: 0.01,
  takes,
  sure: 3,
});

/** A window that finds `marks`, and remembers what it was asked to draw. */
const portsOf = (marks: DustSpeck[]) => {
  const drawn: string[][] = [];
  return {
    drawn,
    pixels: async ({ steps }: Pick<PhotoDocument, 'steps'>) => {
      drawn.push(steps.map(({ toolId }) => toolId));
      return { width: 4, height: 4, data: new Uint8ClampedArray(64) };
    },
    dust: async () => marks,
  };
};

const healedOn = async (
  photo: PhotoDocument,
  ports: ReturnType<typeof portsOf>,
  sensitivity?: number,
) => {
  const flow = await dustFlow(photo, ports, sensitivity);
  if (isFlowProblem(flow)) throw new Error(flow.problem);
  return after(photo, flow.make(photo, []));
};

const xs = (photo: PhotoDocument) => {
  const step = dustStep(photo);
  return step ? strokesOf(step).map(({ points }) => points[0]) : [];
};

describe('healing dust', () => {
  it('heals what stands out on a layer of its own, over what is under it', async () => {
    const photo = after(
      EMPTY,
      insertStep(EMPTY, {
        toolId: 'layer:crop',
        index: 0,
        values: {},
        others: [],
      }),
    );
    const ports = portsOf([speck(0.2), speck(0.4), speck(0.6, 0.008)]);
    const healed = await healedOn(photo, ports);
    expect(ports.drawn).toEqual([['layer:crop']]);
    expect(xs(healed)).toEqual([0.2, 0.4]);
    expect(dustStep(healed)?.name).toBe('Dust');
    expect(blemishStep(healed)).toBeUndefined();
  });

  it('goes over its layer again, what was healed of it not in the way', async () => {
    const healed = await healedOn(EMPTY, portsOf([speck(0.2)]));
    const ports = portsOf([speck(0.5), speck(0.7)]);
    const again = await healedOn(healed, ports);
    expect(ports.drawn).toEqual([[]]);
    expect(xs(again)).toEqual([0.5, 0.7]);
    expect(again.steps).toHaveLength(1);
    // None here: the layer goes.
    const none = await healedOn(healed, portsOf([]));
    expect(none.steps).toEqual([]);
  });

  it('says so when there is nothing to heal, and stays apart from blemishes', async () => {
    expect(await dustFlow(EMPTY, portsOf([]))).toEqual({ problem: 'nothing' });
    const spotted = after(
      EMPTY,
      healBlemishes(
        EMPTY,
        {
          strokes: [{ erase: false, size: 1, soft: 20, points: [0.1, 0.1] }],
          after: null,
        },
        [],
      ),
    );
    const both = await healedOn(spotted, portsOf([speck(0.2)]));
    expect(both.steps).toHaveLength(2);
    expect(xs(both)).toEqual([0.2]);
  });
});
