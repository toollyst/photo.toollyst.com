import type { FlatField } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  flatFieldOf,
  foundBy,
  insertStep,
  jobsOf,
  ownStep,
  type PhotoDocument,
  paperDocument,
  playFlow,
  recordCommands,
  setFlatField,
  syncSettings,
} from '../../src';
import { after, EMPTY } from '../fixtures';

const LENS = 'layer:lens-correction';

const FIELD: FlatField = {
  name: 'paper.jpg',
  across: 2,
  down: 1,
  stops: Array.from({ length: 5 * 4 * 3 }, (_, i) => i * 10),
  lies: 1,
};

const evened = (photo = EMPTY, how = {}) =>
  after(photo, setFlatField(photo, FIELD, {}, how));
const lensJob = (photo: PhotoDocument) =>
  jobsOf(photo).find(({ layers }) => layers[0]?.kind === 'lens-correction')
    ?.layers[0].props;

describe('a photo evened by white paper', () => {
  it('has it on its own lens correction, and lets it go', () => {
    const on = evened();
    expect(flatFieldOf(on)).toEqual(FIELD);
    expect(setFlatField(on, FIELD)).toBeNull();
    const less = setFlatField(on, FIELD, { light: 0, color: 40 });
    expect(less?.steps[0].values).toMatchObject({
      flatLight: 0,
      flatColor: 40,
    });
    expect(flatFieldOf(after(on, setFlatField(on, null)))).toBeNull();
    expect(setFlatField(EMPTY, null)).toBeNull();
  });

  it('a RAW’s is told where its highlights roll off from, as Camera RAW has them now', () => {
    expect(lensJob(evened())?.flatKnee).toBe(0);
    expect(lensJob(evened(EMPTY, { raw: true }))?.flatKnee).toBeCloseTo(0.8);
    const developed = (highlights: number) => {
      return after(
        EMPTY,
        insertStep(EMPTY, {
          toolId: 'layer:raw',
          index: 0,
          values: { linear: 'camera', highlights },
          others: [],
        }),
      );
    };
    const raw = evened(developed(-100), { raw: true });
    expect(lensJob(raw)?.flatKnee).toBeCloseTo(0.35);
    // The very same lens step, its highlights moved under it.
    const moved = {
      ...raw,
      steps: raw.steps.map((step) =>
        step.toolId === 'layer:raw'
          ? { ...step, values: { ...step.values, highlights: 0 } }
          : step,
      ),
    };
    expect(lensJob(moved)?.flatKnee).toBeCloseTo(0.8);
  });

  it('a RAW of paper is measured in its own light, any other as it was opened', () => {
    expect(paperDocument(null).steps).toEqual([]);
    expect(paperDocument('camera').steps[0].values).toMatchObject({
      linear: 'camera',
      auto: false,
      exposure: -0.5,
    });
  });

  it('synced settings leave each photo its own', () => {
    const edit = syncSettings(EMPTY, evened(), ['lens'], 'a');
    const step = edit && ownStep(after(EMPTY, edit), LENS);
    expect(step?.values.flat ?? null).toBeNull();
  });

  it('an action turns it the way each photo lies', async () => {
    const edit = foundBy(setFlatField(EMPTY, FIELD, { light: 50 }), {
      find: 'flat',
      field: FIELD,
      light: 50,
    });
    if (!edit) throw new Error('nothing changed');
    const done = after(EMPTY, edit);
    const commands = recordCommands(
      [{ label: edit.label, before: EMPTY, after: done, again: edit.again }],
      { size: { width: 300, height: 200 } },
    );
    const never = () => {
      throw new Error('not asked');
    };
    const played = await playFlow(
      EMPTY,
      { commands },
      {
        measure: never,
        pixels: never,
        dust: never,
        answer: never,
        bake: never,
        faces: never,
        focal35: never,
        lean: never,
        gathered: never,
        profile: never,
        lies: async () => ({ lies: 6, raw: true }),
      },
      { size: { width: 200, height: 300 } },
    );
    const values = played && ownStep(after(EMPTY, played), LENS)?.values;
    expect(values).toMatchObject({
      flatLight: 50,
      flat: { across: 1, down: 2, lies: 6 },
    });
    expect(values?.flatKnee).toBeCloseTo(0.8);
  });
});
