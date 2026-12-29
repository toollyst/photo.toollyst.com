import {
  BOARD_TOOL,
  type PhotoDocument,
  type Step,
  type StepGroup,
  settle,
} from '@photo/doc';
import type { Photo, PhotoResults } from '@photo/editor';
import { fastestOf, tenfoldBound } from '@photo/engine/testing';
import { describe, expect, it } from 'vitest';

import { stackRows } from '../src/widgets/layer-stack/lib/stack-rows';

/*
 * Illustrator's layer budget (the user, 2026-10-23): the stack lists a
 * document of 30,000 layers in time that grows as its layers do. Timed on
 * 3,000 layers and on 30,000, never a hundred times as long.
 */

/** `n` shapes, each on a layer of its own, the middle one picked; `corrected`: each with a correction of its own on it. */
function photoOf(n: number, corrected = false): Photo {
  const steps: Step[] = [];
  const groups: Record<string, StepGroup> = {};
  for (let k = 0; k < n; k++) {
    const id = `layer-${k}`;
    groups[id] = { id, name: `Shape ${k}`, enabled: true, board: true };
    steps.push(
      {
        id: `own-${k}`,
        toolId: BOARD_TOOL,
        values: {},
        enabled: true,
        groupId: id,
      },
      {
        id: `shape-${k}`,
        toolId: 'layer:shape',
        values: { shape: 'rect' },
        enabled: true,
        groupId: id,
      },
    );
    if (corrected) {
      steps.push({
        id: `adjust-${k}`,
        toolId: 'layer:adjust',
        values: {},
        enabled: true,
        groupId: id,
      });
    }
  }
  const raw: PhotoDocument = {
    steps,
    groups,
    selection: { kind: 'step', stepId: `shape-${Math.floor(n / 2)}` },
  };
  return {
    id: `photo-${n}`,
    name: 'design.svg',
    source: {
      blob: new Blob(),
      url: '',
      thumbUrl: 'source',
      thumbBlob: new Blob(),
      width: 4000,
      height: 3000,
      type: 'image/png',
      size: 0,
    },
    ...settle(raw, raw),
    createdAt: 0,
    updatedAt: 0,
  } as Photo;
}

/** Results for every other step, as a run part way through gives them. */
const resultsOf = (photo: Photo): PhotoResults => ({
  steps: Object.fromEntries(
    photo.steps
      .filter((_, index) => index % 2)
      .map((step) => [
        step.id,
        {
          width: 1,
          height: 1,
          thumbUrl: `thumb-${step.id}`,
          passthrough: false,
          summary: '',
          chain: step.id,
        },
      ]),
  ),
});

describe('a layer that couldn’t be drawn', () => {
  it('is marked on its own row, with why, and only while it is on', () => {
    const photo = photoOf(3);
    const failing: PhotoResults = {
      steps: {},
      undrawn: { 'shape-1': 'No picture.', 'own-1': 'No mask.' },
    };
    const marked = (of: Photo) =>
      stackRows(of, failing).flatMap((row) =>
        row.failed ? [[row.key, row.failed]] : [],
      );
    expect(marked(photo)).toEqual([['layer-1', ['No mask.', 'No picture.']]]);
    const hidden = {
      ...photo.groups,
      'layer-1': { ...photo.groups['layer-1'], enabled: false },
    };
    expect(marked({ ...photo, groups: hidden })).toEqual([]);
  });
});

describe('what corrects one layer only', () => {
  const rowsOf = (photo: Photo) =>
    stackRows(photo, undefined).map(({ key, depth, selected }) => [
      key,
      depth,
      selected,
    ]);

  it('is a row a step in under it, picked by its own', () => {
    const photo = photoOf(2, true);
    expect(rowsOf(photo)).toEqual([
      ['layer-1', 0, true],
      ['adjust-1', 1, false],
      ['layer-0', 0, false],
      ['adjust-0', 1, false],
      ['source', 0, false],
    ]);
    // The row says which is picked, not the thing's.
    expect(
      rowsOf({ ...photo, selection: { kind: 'step', stepId: 'adjust-1' } }),
    ).toMatchObject([['layer-1', 0, false], ['adjust-1', 1, true], {}, {}, {}]);
  });

  it('is one of several on a layer: each of them is a row under it', () => {
    const photo = photoOf(1, true);
    const several = {
      ...photo,
      steps: [
        ...photo.steps,
        {
          ...photo.steps[1],
          id: 'shape-more',
        },
      ],
    };
    expect(rowsOf(several).map(([key]) => key)).toEqual([
      'layer-0',
      'shape-more',
      'adjust-0',
      'shape-0',
      'source',
    ]);
  });
});

describe('the layer stack of 30,000 layers', () => {
  it('has a row for each, the picked one picked', { timeout: 300_000 }, () => {
    const photo = photoOf(30_000);
    const rows = stackRows(photo, resultsOf(photo));
    // Every layer and the photo under them.
    expect(rows).toHaveLength(30_001);
    expect(rows.filter((row) => row.selected).map((row) => row.key)).toEqual([
      'layer-15000',
    ]);
    expect(rows.at(-1)?.key).toBe('source');
    expect(rows[0]?.key).toBe('layer-29999');
    expect(rows[0]?.thumbUrl).toBe('thumb-shape-29999');
  });

  it('lists them in time that grows as they do', {
    timeout: 300_000,
  }, async () => {
    const small = photoOf(3_000);
    const large = photoOf(30_000);
    const smallResults = resultsOf(small);
    const largeResults = resultsOf(large);
    const most = tenfoldBound(
      await fastestOf(() => stackRows(small, smallResults)),
    );
    // And with no results yet, as when it opens.
    expect(await fastestOf(() => stackRows(large, undefined))).toBeLessThan(
      most,
    );
    expect(await fastestOf(() => stackRows(large, largeResults))).toBeLessThan(
      most,
    );
  });

  it('and so with each corrected on its own', {
    timeout: 300_000,
  }, async () => {
    const small = photoOf(3_000, true);
    const large = photoOf(30_000, true);
    const most = tenfoldBound(
      await fastestOf(() => stackRows(small, undefined)),
    );
    expect(await fastestOf(() => stackRows(large, undefined))).toBeLessThan(
      most,
    );
  });
});

it('marks a color the photo’s Black & white leaves nothing: it isn’t hidden', () => {
  const photo = photoOf(1);
  const own = (toolId: string, enabled = true): Step => ({
    id: toolId,
    toolId,
    values: {},
    enabled,
  });
  const rows = (gray: boolean) =>
    stackRows(
      {
        ...photo,
        steps: [
          own('layer:black-white', gray),
          own('layer:mixer'),
          own('layer:point-color', false),
          ...photo.steps,
        ],
      },
      undefined,
    ).map(({ key, shown, grayed }) => [key, shown, grayed]);
  expect(rows(true).slice(1)).toEqual([
    ['photo::0', true, undefined],
    ['layer:point-color', false, undefined],
    ['layer:mixer', true, true],
    ['layer:black-white', true, undefined],
    ['source', undefined, undefined],
  ]);
  expect(rows(false)[3]).toEqual(['layer:mixer', true, undefined]);
});

it('lists the photo’s lens right over the photo, and no other canvas step', () => {
  const photo = photoOf(1);
  const own = (toolId: string, more: Partial<Step> = {}): Step => ({
    id: toolId,
    toolId,
    values: {},
    enabled: true,
    ...more,
  });
  const rows = stackRows(
    {
      ...photo,
      steps: [
        own('layer:raw'),
        own('layer:lens-correction', { photoSide: true, enabled: false }),
        own('layer:transform'),
        own('layer:crop'),
        own('layer:adjust'),
        ...photo.steps,
      ],
    },
    { steps: {}, undrawn: { 'layer:wide-angle': 'No lens.' } },
  );
  expect(rows.map(({ key }) => key)).toEqual([
    'layer-0',
    // The photo's own, listed as one.
    'photo::0',
    'layer:adjust',
    'layer:lens-correction',
    'source',
  ]);
  expect(rows[3]).toMatchObject({
    shown: false,
    locked: false,
    select: { kind: 'step', stepId: 'layer:lens-correction' },
  });
});
