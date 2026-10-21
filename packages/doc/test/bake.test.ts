import { describe, expect, it } from 'vitest';

import {
  addLayer,
  type Bake,
  type BakePlan,
  BITMAP_TOOL,
  BOARD_TOOL,
  bakeLayers,
  bakePlan,
  DOCUMENT_VERSION,
  insertStep,
  type PhotoDocument,
  readDocument,
  savedDocument,
  settle,
  stepAssets,
} from '../src';
import { add, EMPTY, tools } from './fixtures';

const PLACEMENT = { x: 0.1, y: 0.2, width: 0.3, height: 0.4, rotation: 0 };

/** Plans a bake and does it, as the editor does once the pixels are drawn. */
function baked(photo: PhotoDocument, bake: Bake) {
  const plan = bakePlan(photo, bake);
  if (!plan) throw new Error('cannot bake');
  const edit = bakeLayers(photo, bake, {
    assetId: 'asset-1',
    placement: PLACEMENT,
    plan,
  });
  if (!edit) throw new Error('nothing to do');
  return { plan, edit, photo: settle(photo, edit) };
}

const boardIds = (photo: PhotoDocument) =>
  photo.steps.filter((step) => step.toolId === BOARD_TOOL).map((s) => s.id);

/** A photo with a text layer under a shape layer, over a tone adjustment. */
function stack() {
  const toned = settle(
    EMPTY,
    insertStep(EMPTY, {
      toolId: 'layer:tone',
      index: 0,
      others: [],
    }) ?? { steps: [], selection: { kind: 'output' } },
  );
  return add(add(toned, 'layer:text'), 'layer:shape');
}

describe('merge', () => {
  it('turns two layers into one Pixels layer where the top one was', () => {
    const photo = stack();
    const [text, shape] = boardIds(photo);
    const {
      plan,
      edit,
      photo: after,
    } = baked(photo, {
      kind: 'merge',
      ids: [text, shape],
    });
    expect(plan.clear).toBe(true);
    // Drawn: both layers whole; under them, the adjustment.
    expect(plan.draw.map((job) => job.layers[0]?.kind)).toEqual([
      'board',
      'text',
      'board',
      'shape',
    ]);
    expect(plan.under).toHaveLength(1);
    expect(edit.label).toBe('Merge layers');
    expect(tools(after)).toEqual(['layer:tone', BOARD_TOOL, BITMAP_TOOL]);
    const pixels = after.steps[2];
    expect(pixels.values).toMatchObject({
      asset: 'asset-1',
      placement: PLACEMENT,
    });
    expect(after.groups[pixels.groupId ?? '']).toMatchObject({
      name: 'Shape',
      board: true,
    });
    expect(after.selection).toEqual({ kind: 'step', stepId: pixels.id });
    expect(stepAssets(after.steps)).toEqual(['asset-1']);
  });

  it('merges one layer down into the layer under it', () => {
    const photo = stack();
    const [, shape] = boardIds(photo);
    const { edit, photo: after } = baked(photo, {
      kind: 'merge',
      ids: [shape],
    });
    expect(edit.label).toBe('Merge down');
    expect(tools(after)).toEqual(['layer:tone', BOARD_TOOL, BITMAP_TOOL]);
  });

  it('does not merge down onto an adjustment or the photo', () => {
    const photo = stack();
    const [text] = boardIds(photo);
    expect(bakePlan(photo, { kind: 'merge', ids: [text] })).toBeNull();
    const alone = add(EMPTY, 'layer:text');
    const [only] = boardIds(alone);
    expect(bakePlan(alone, { kind: 'merge', ids: [only] })).toBeNull();
  });

  it('keeps things on one layer on it, as one thing', () => {
    const one = add(EMPTY, 'layer:text');
    // Selected text: the shape goes on the same layer.
    const edit = addLayer(one, { toolId: 'layer:shape', name: 'Shape' }, []);
    if (!edit) throw new Error('nothing to do');
    const photo = settle(one, edit);
    const [, text, shape] = photo.steps;
    const { photo: after } = baked(photo, {
      kind: 'merge',
      ids: [text.id, shape.id],
    });
    expect(tools(after)).toEqual([BOARD_TOOL, BITMAP_TOOL]);
    expect(after.steps[1].groupId).toBe(photo.steps[0].groupId);
  });

  it('is refused when the layers changed after the pixels were drawn', () => {
    const photo = stack();
    const [text, shape] = boardIds(photo);
    const bake: Bake = { kind: 'merge', ids: [text, shape] };
    const plan = bakePlan(photo, bake) as BakePlan;
    const moved: PhotoDocument = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.toolId === 'layer:text'
          ? { ...step, values: { ...step.values, text: 'Changed' } }
          : step,
      ),
    };
    expect(
      bakeLayers(moved, bake, { assetId: 'a', placement: PLACEMENT, plan }),
    ).toBeNull();
  });
});

describe('rasterize', () => {
  it('turns what is on a layer into pixels on the same layer', () => {
    const photo = stack();
    const [text] = boardIds(photo);
    const {
      plan,
      edit,
      photo: after,
    } = baked(photo, {
      kind: 'rasterize',
      id: text,
    });
    // The text alone, off its layer: the layer keeps its own settings.
    expect(plan.draw).toHaveLength(1);
    expect(plan.draw[0].board).toBeUndefined();
    expect(edit.label).toBe('Rasterize Text');
    expect(tools(after)).toEqual([
      'layer:tone',
      BOARD_TOOL,
      BITMAP_TOOL,
      BOARD_TOOL,
      'layer:shape',
    ]);
    expect(after.steps[1].id).toBe(text);
  });

  it('keeps how a thing mixes, drawing it at full strength', () => {
    const photo = add(EMPTY, 'layer:text');
    const text = photo.steps[1];
    const faded: PhotoDocument = {
      ...photo,
      steps: [
        photo.steps[0],
        { ...text, values: { ...text.values, opacity: 40, blend: 'multiply' } },
      ],
    };
    const { plan, photo: after } = baked(faded, {
      kind: 'rasterize',
      id: text.id,
    });
    expect(plan.draw[0].layers[0].props).toMatchObject({
      opacity: 100,
      blend: 'source-over',
    });
    expect(after.steps[1].values).toMatchObject({
      opacity: 40,
      blend: 'multiply',
      asset: 'asset-1',
    });
  });

  it('does not rasterize an adjustment, or pixels again', () => {
    const photo = stack();
    expect(
      bakePlan(photo, { kind: 'rasterize', id: photo.steps[0].id }),
    ).toBeNull();
    const [text] = boardIds(photo);
    const { photo: after } = baked(photo, { kind: 'rasterize', id: text });
    expect(
      bakePlan(after, { kind: 'rasterize', id: after.steps[2].id }),
    ).toBeNull();
  });
});

describe('stamp visible', () => {
  it('draws everything visible into a new layer on top', () => {
    const photo = stack();
    const { plan, edit, photo: after } = baked(photo, { kind: 'stamp' });
    expect(plan.clear).toBe(false);
    expect(plan.draw).toEqual([]);
    expect(plan.under).toHaveLength(photo.steps.length);
    expect(edit.label).toBe('Stamp visible');
    expect(tools(after).slice(-2)).toEqual([BOARD_TOOL, BITMAP_TOOL]);
    expect(after.steps.slice(0, photo.steps.length)).toEqual(photo.steps);
  });

  it('stamps the photo itself when there are no layers', () => {
    const { photo: after } = baked(EMPTY, { kind: 'stamp' });
    expect(tools(after)).toEqual([BOARD_TOOL, BITMAP_TOOL]);
  });

  it('goes under the export settings', () => {
    const exported = settle(
      EMPTY,
      insertStep(EMPTY, {
        toolId: 'layer:encode',
        index: 0,
        others: [],
      }) ?? { steps: [], selection: { kind: 'output' } },
    );
    const { photo: after } = baked(exported, { kind: 'stamp' });
    expect(tools(after)).toEqual([BOARD_TOOL, BITMAP_TOOL, 'layer:encode']);
  });
});

describe('kept documents', () => {
  it('read back as they were saved', () => {
    const photo = stack();
    const kept = JSON.parse(JSON.stringify(savedDocument(photo)));
    expect(kept.version).toBe(DOCUMENT_VERSION);
    expect(readDocument(kept)).toEqual(photo);
  });

  it('are brought up to date a version at a time', () => {
    const old = {
      version: 1,
      layers: [{ id: 's', toolId: 'layer:text', values: {}, enabled: true }],
      groups: {},
      selection: { kind: 'step', stepId: 's' },
    };
    const read = readDocument(old, {
      current: 2,
      migrations: {
        1: ({ layers, ...rest }) => ({ ...rest, steps: layers }),
      },
    });
    expect(read.steps.map((step) => step.id)).toEqual(['s']);
    expect(read.selection).toEqual({ kind: 'step', stepId: 's' });
  });

  it('keep the flat ends a shape’s outline had before ends could be chosen', () => {
    const shape = (id: string, values: Record<string, unknown>) => ({
      id,
      toolId: 'layer:shape',
      values,
      enabled: true,
    });
    const read = readDocument({
      version: 2,
      steps: [
        shape('box', { shape: 'rect', dash: 'dashed', strokeWidth: 1 }),
        shape('line', { shape: 'line', strokeWidth: 1 }),
        shape('set', { shape: 'star', cap: 'square' }),
        { id: 'pen', toolId: 'layer:path', values: {}, enabled: true },
      ],
      groups: {},
      selection: { kind: 'output' },
    });
    expect(read.steps.map((step) => step.values.cap)).toEqual([
      'butt',
      // A line's and a path's ends were round, as they start now.
      undefined,
      'square',
      undefined,
    ]);
  });

  it('keep the effects drawn normally that were before they had blend modes', () => {
    const board = (id: string, values: Record<string, unknown>) => ({
      id,
      toolId: BOARD_TOOL,
      values,
      enabled: true,
    });
    const read = readDocument({
      version: 6,
      steps: [
        board('old', { styleShadow: true, styleInnerGlow: true }),
        board('off', { styleGlow: false }),
        board('set', { styleShadow: true, styleShadowBlend: 'screen' }),
      ],
      groups: {},
      selection: { kind: 'output' },
      comps: [
        {
          id: 'c',
          name: 'A',
          visibility: {},
          position: {},
          appearance: { old: { styleGlow: true } },
        },
      ],
      library: {
        graphicStyles: [
          { id: 'g', name: 'Glow', style: { styleInnerShadow: true } },
        ],
      },
    });
    const [old, off, set] = read.steps.map((step) => step.values);
    expect(old).toMatchObject({
      styleShadowBlend: 'source-over',
      styleInnerGlowBlend: 'source-over',
    });
    expect(old.styleGlowBlend).toBeUndefined();
    expect(off.styleGlowBlend).toBeUndefined();
    expect(set.styleShadowBlend).toBe('screen');
    expect(read.comps?.[0].appearance.old).toMatchObject({
      styleGlowBlend: 'source-over',
    });
    expect(read.library?.graphicStyles?.[0].style).toMatchObject({
      styleInnerShadowBlend: 'source-over',
    });
  });

  it('keep sharp the polygons and stars that kept a radius from a rectangle', () => {
    const shape = (id: string, values: Record<string, unknown>) => ({
      id,
      toolId: 'layer:shape',
      values,
      enabled: true,
    });
    const read = readDocument({
      version: 9,
      steps: [
        shape('star', { shape: 'star', radius: 20 }),
        shape('six', { shape: 'polygon', radius: 5 }),
        shape('box', { shape: 'rect', radius: 20 }),
      ],
      groups: {},
      selection: { kind: 'output' },
    });
    expect(read.steps.map((step) => step.values.radius)).toEqual([0, 0, 20]);
  });

  it('keep the lines of text justified before spaces could close', () => {
    const text = (id: string, values: Record<string, unknown>) => ({
      id,
      toolId: 'layer:text',
      values: { text: 'a b', ...values },
      enabled: true,
    });
    const read = readDocument({
      version: 10,
      steps: [
        text('justified', { align: 'justify' }),
        text('a paragraph', {
          align: 'left',
          runs: [{ start: 0, end: 1, align: 'justify-all' }],
        }),
        text('left', { align: 'left' }),
        text('set', { align: 'justify', wordSpacingMin: 90 }),
      ],
      groups: {},
      selection: { kind: 'output' },
    });
    expect(read.steps.map((step) => step.values.wordSpacingMin)).toEqual([
      100,
      100,
      undefined,
      90,
    ]);
  });

  it('refuse a newer version and damaged ones', () => {
    expect(() =>
      readDocument({ ...savedDocument(EMPTY), version: DOCUMENT_VERSION + 1 }),
    ).toThrow(/newer version/);
    expect(() => readDocument({ version: 1, steps: 'no' })).toThrow(/damaged/);
    expect(() => readDocument(null)).toThrow(/damaged/);
  });

  it('select what is there', () => {
    const read = readDocument({
      ...savedDocument(EMPTY),
      selection: { kind: 'step', stepId: 'gone' },
    });
    expect(read.selection).toEqual({ kind: 'output' });
  });
});
