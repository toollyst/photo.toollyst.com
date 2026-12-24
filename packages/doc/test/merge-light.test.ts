import { describe, expect, it } from 'vitest';

import {
  type Flow,
  isFlowProblem,
  jobsOf,
  mergeLightFlow,
  needsLight,
  type PhotoDocument,
  RAW_TOOL,
  resizeCanvas,
  STACK_TOOL,
  stepAssets,
} from '../src';
import { after, EMPTY, layered, tools } from './fixtures';

/*
 * What a merge that keeps the light needs besides its settings: the camera
 * data of each RAW, the photo's own developed first, all one edit.
 */

/** The window, where photos named `raw…` and this one are camera RAWs, those of `gone` with their file away. */
function window(gone: string[] = []) {
  const asked: string[] = [];
  const forgotten: string[] = [];
  return {
    asked,
    forgotten,
    async cameraData(id = '') {
      asked.push(id);
      if (gone.includes(id)) throw new Error('gone');
      if (id && !id.startsWith('raw')) return null;
      return `data-${id || 'own'}`;
    },
    forget: (ids: string[]) => void forgotten.push(...ids),
  };
}

async function made(photo: PhotoDocument, flow: Promise<Flow<string>>) {
  const got = await flow;
  if (isFlowProblem(got)) throw new Error(got.problem);
  const edit = got.make(photo, []);
  if (!edit) throw new Error('nothing to do');
  return { photo: after(photo, edit), edit };
}

const LIGHT = { mode: 'light', photos: ['raw-a', 'jpeg'] };

const layerOf = (photo: PhotoDocument, tool: string) => {
  const at = photo.steps.findIndex((step) => step.toolId === tool);
  return jobsOf(photo)[at].layers[0].props;
};

describe('a merge that keeps the light', () => {
  it('goes under the other layers and after the canvas steps, on the photo developed from its own data', async () => {
    const texted = layered(EMPTY, 'layer:text', { values: { text: 'Hi' } });
    const size = { width: 100, height: 100 };
    const start = after(
      texted.photo,
      resizeCanvas(texted.photo, size, { width: 120, height: 100 }),
    );
    const { photo, edit } = await made(
      start,
      mergeLightFlow(start, window(), { values: LIGHT }),
    );
    const kinds = tools(photo);
    expect(kinds[0]).toBe(RAW_TOOL);
    expect(kinds.indexOf(STACK_TOOL)).toBe(
      kinds.findIndex((kind) => !['layer:raw', 'layer:canvas'].includes(kind)),
    );
    expect(photo.steps.find(({ id }) => id === edit.result)?.values).toEqual(
      expect.objectContaining({
        ...LIGHT,
        cameras: [{ photo: 'raw-a', data: 'data-raw-a' }],
      }),
    );
    expect(stepAssets(photo.steps)).toEqual(
      expect.arrayContaining(['data-own', 'data-raw-a']),
    );
  });

  it('has the RAW keep light past white, and tells the merge how it is developed, only while it is on', async () => {
    const { photo } = await made(
      EMPTY,
      mergeLightFlow(EMPTY, window(), { values: LIGHT }),
    );
    expect(layerOf(photo, RAW_TOOL).pastWhite).toBe(true);
    expect(layerOf(photo, STACK_TOOL).cameras).toEqual([
      { photo: 'raw-a', data: 'data-raw-a' },
      {
        photo: '',
        data: 'data-own',
        develop: { exposure: 0, auto: true, temperature: 0, tint: 0 },
      },
    ]);
    const hidden = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.toolId === STACK_TOOL ? { ...step, enabled: false } : step,
      ),
    };
    expect(layerOf(hidden, RAW_TOOL).pastWhite).toBe(false);
    const fused = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.toolId === STACK_TOOL
          ? { ...step, values: { ...step.values, mode: 'hdr' } }
          : step,
      ),
    };
    expect(layerOf(fused, RAW_TOOL).pastWhite).toBe(false);
  });

  it('takes up a merge already there, and reads only the RAWs it hasn’t yet', async () => {
    const old = layered(EMPTY, STACK_TOOL, {
      values: { mode: 'hdr', photos: ['jpeg'] },
    });
    const values = old.photo.steps[0].values;
    const next = { ...values, ...LIGHT };
    expect(needsLight(STACK_TOOL, old.photo.steps[0], next)).toBe(true);
    const first = await made(
      old.photo,
      mergeLightFlow(old.photo, window(), { stepId: old.id, values: next }),
    );
    expect(first.edit.result).toBe(old.id);
    const step = first.photo.steps.find(({ id }) => id === old.id);
    if (!step) throw new Error('no merge');
    expect(needsLight(STACK_TOOL, step, { ...step.values, opacity: 50 })).toBe(
      false,
    );

    const more = { ...step.values, photos: ['raw-b', 'raw-a'] };
    expect(needsLight(STACK_TOOL, step, more)).toBe(true);
    const ports = window();
    const second = await made(
      first.photo,
      mergeLightFlow(first.photo, ports, { stepId: old.id, values: more }),
    );
    expect(ports.asked).toEqual(['raw-b']);
    expect(
      second.photo.steps.find(({ id }) => id === old.id)?.values.cameras,
    ).toEqual([
      { photo: 'raw-b', data: 'data-raw-b' },
      { photo: 'raw-a', data: 'data-raw-a' },
    ]);
  });

  it('changes nothing when a RAW can’t be read again, and says which', async () => {
    const ports = window(['raw-a']);
    expect(await mergeLightFlow(EMPTY, ports, { values: LIGHT })).toEqual({
      problem: 'raw-gone',
      photo: 'raw-a',
    });
    expect(ports.forgotten).toEqual(['data-own']);
    expect(
      await mergeLightFlow(EMPTY, window(['']), { values: LIGHT }),
    ).toEqual({ problem: 'raw-gone', photo: null });
  });
});
