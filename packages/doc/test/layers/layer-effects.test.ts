import { layerStyle, listedStyle } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  changeLayerEffects,
  copyLayerEffects,
  editStepProps,
  type LayerEffectsChange,
  layerEffects,
  litEffects,
  type PhotoDocument,
  reframeStep,
  setGlobalLight,
  settle,
  transformSteps,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const box = (x: number) => ({
  x,
  y: 0.1,
  width: 0.2,
  height: 0.2,
  rotation: 0,
});

/** Shapes on layers of their own. */
function shapes(count: number) {
  let photo = EMPTY;
  const things: string[] = [];
  const layers: string[] = [];
  for (let i = 0; i < count; i++) {
    const made = layered(photo, 'layer:shape', {
      values: { placement: box(i * 0.25) },
    });
    photo = made.photo;
    things.push(made.id);
    layers.push(
      photo.steps.find((step) => step.id === made.id)?.groupId as string,
    );
  }
  return { photo, things, layers };
}

const doing = (
  photo: PhotoDocument,
  id: string,
  ...changes: LayerEffectsChange[]
) =>
  changes.reduce(
    (now, change) => after(now, changeLayerEffects(now, [id], change)),
    photo,
  );
const listed = (photo: PhotoDocument, id: string) =>
  layerEffects(photo, id)?.list.map(({ effect, at }) => `${effect}${at}`);
const own = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find(
    (each) => each.groupId === id && each.toolId === 'layer:board',
  );
  if (!step) throw new Error('no layer');
  return step;
};

describe('a layer’s effects', () => {
  it('are put on it by the thing on it or by itself, several of a kind, the last over the others', () => {
    const { photo, things, layers } = shapes(1);
    const now = doing(
      photo,
      things[0],
      { do: 'add', effect: 'styleStroke', values: { styleStrokeWidth: 4 } },
      { do: 'add', effect: 'styleShadow' },
      { do: 'add', effect: 'styleStroke', values: { styleStrokeWidth: 1 } },
      { do: 'add', effect: 'styleGlow' },
    );
    expect(listed(now, layers[0])).toEqual([
      'styleStroke0',
      'styleStroke1',
      'styleGlow0',
      'styleShadow0',
    ]);
    const drawn = layerStyle(own(now, layers[0]).values);
    expect(drawn?.stroke?.map(({ width }) => width)).toEqual([1, 4]);
    // Of a kind there is one of, one more is that one anew.
    const again = doing(now, layers[0], { do: 'add', effect: 'styleGlow' });
    expect(listed(again, layers[0])).toHaveLength(4);
  });

  it('are put in another order, copied, set and taken away, each by itself', () => {
    const { photo, layers } = shapes(1);
    const [id] = layers;
    const two = doing(
      photo,
      id,
      { do: 'add', effect: 'styleStroke', values: { styleStrokeWidth: 4 } },
      { do: 'add', effect: 'styleStroke', values: { styleStrokeWidth: 1 } },
    );
    const widths = (now: PhotoDocument) =>
      layerStyle(own(now, id).values)?.stroke?.map(({ width }) => width);
    const at = { effect: 'styleStroke', at: 0 } as const;
    expect(widths(doing(two, id, { do: 'move', ...at, to: 1 }))).toEqual([
      4, 1,
    ]);
    expect(widths(doing(two, id, { do: 'copy', ...at }))).toEqual([1, 1, 4]);
    expect(widths(doing(two, id, { do: 'remove', ...at }))).toEqual([4]);
    const wide = changeLayerEffects(two, [id], {
      do: 'set',
      effect: 'styleStroke',
      at: 1,
      values: { styleStrokeWidth: 6 },
    });
    expect(wide).toMatchObject({ live: true, label: 'Stroke settings' });
    expect(widths(after(two, wide))).toEqual([1, 6]);
    expect(
      changeLayerEffects(two, [id], { do: 'move', ...at, to: 0 }),
    ).toBeNull();
  });

  it('are hidden one by one or all, as they were set', () => {
    const { photo, layers } = shapes(1);
    const [id] = layers;
    const on = doing(photo, id, {
      do: 'add',
      effect: 'styleShadow',
      values: { styleShadowSize: 9 },
    });
    const off = doing(on, id, {
      do: 'hide',
      effect: 'styleShadow',
      at: 0,
      hidden: true,
    });
    expect(layerStyle(own(off, id).values)).toBeNull();
    expect(listedStyle(own(off, id).values).dropShadow).toMatchObject([
      { size: 9, hidden: true },
    ]);
    const all = doing(on, id, { do: 'hide-all', hidden: true });
    expect(layerStyle(own(all, id).values)).toBeNull();
    expect(layerEffects(all, id)).toMatchObject({ hidden: true });
    const back = doing(all, id, { do: 'hide-all', hidden: false });
    expect(layerStyle(own(back, id).values)).toEqual(
      layerStyle(own(on, id).values),
    );
  });

  it('go to several layers at once in place of theirs, one undo; a locked one keeps its own', () => {
    const { photo, layers } = shapes(4);
    const [a, b, c, d] = layers;
    let now = doing(
      photo,
      a,
      { do: 'add', effect: 'styleShadow', values: { styleShadowSize: 7 } },
      { do: 'add', effect: 'styleShadow' },
    );
    now = doing(now, b, { do: 'add', effect: 'styleBevel' });
    now = {
      ...now,
      groups: { ...now.groups, [d]: { ...now.groups[d], locked: true } },
    };
    now = {
      ...now,
      steps: now.steps.map((step) =>
        step.groupId === d ? { ...step, locked: true } : step,
      ),
    };
    const effects = copyLayerEffects(now, a);
    expect(copyLayerEffects(now, c)).toBeNull();
    if (!effects) throw new Error('nothing copied');
    const pasted = after(
      now,
      changeLayerEffects(now, [b, c, d], { do: 'paste', effects }),
    );
    expect(listed(pasted, b)).toEqual(['styleShadow0', 'styleShadow1']);
    expect(listed(pasted, c)).toEqual(['styleShadow0', 'styleShadow1']);
    expect(listed(pasted, d)).toEqual([]);
    expect(
      listed(
        after(pasted, changeLayerEffects(pasted, [a, b, c], { do: 'clear' })),
        b,
      ),
    ).toEqual([]);
  });

  it('give a thing on a shared layer one of its own', () => {
    const { photo, layers, things } = shapes(1);
    const second = layered(
      { ...photo, selection: { kind: 'step', stepId: things[0] } },
      'layer:text',
      { onSelected: true },
    );
    const now = doing(second.photo, second.id, {
      do: 'add',
      effect: 'styleShadow',
    });
    expect(listed(now, second.id)).toEqual(['styleShadow0']);
    expect(listed(now, layers[0])).toEqual([]);
  });
});

describe('the light they share', () => {
  it('turns with any of them, in more than one of a kind too', () => {
    const { photo, layers } = shapes(2);
    const [a, b] = layers;
    let now = doing(
      photo,
      a,
      { do: 'add', effect: 'styleShadow' },
      { do: 'add', effect: 'styleShadow' },
    );
    now = doing(now, b, { do: 'add', effect: 'styleBevel' });
    const alone = { styleShadowGlobal: false, styleShadowAngle: 10 };
    now = doing(now, b, { do: 'add', effect: 'styleShadow', values: alone });
    expect(litEffects(now)).toBe(3);
    const turned = doing(now, a, {
      do: 'set',
      effect: 'styleShadow',
      at: 1,
      values: { styleShadowAngle: 45 },
    });
    const angles = (doc: PhotoDocument, id: string) => {
      const { dropShadow = [], bevel } = listedStyle(own(doc, id).values);
      return [...dropShadow, ...(bevel ? [bevel] : [])].map(
        ({ angle }) => angle,
      );
    };
    expect(angles(turned, a)).toEqual([45, 45]);
    expect(angles(turned, b)).toEqual([10, 45]);
    const set = after(turned, setGlobalLight(turned, { angle: -30 }));
    expect(angles(set, a)).toEqual([-30, -30]);
    // One more, or another order, turns nothing.
    const more = doing(set, a, { do: 'add', effect: 'styleShadow' });
    expect(angles(more, a)).toEqual([-30, -30, -30]);
  });
});

describe('growing with the layer', () => {
  const sized = () => {
    const { photo, things, layers } = shapes(1);
    const now = doing(
      photo,
      things[0],
      { do: 'add', effect: 'styleStroke', values: { styleStrokeWidth: 2 } },
      { do: 'add', effect: 'styleStroke', values: { styleStrokeWidth: 1 } },
    );
    return { now, thing: things[0], layer: layers[0] };
  };
  const grow = (photo: PhotoDocument, id: string, by: number) =>
    after(
      photo,
      transformSteps(photo, [id], {
        from: { x: 0, y: 0, width: 1, height: 1 },
        to: { x: 0, y: 0, width: by, height: by },
      }),
    );
  const widths = (photo: PhotoDocument, id: string) =>
    layerStyle(own(photo, id).values)?.stroke?.map(({ width }) => width);

  it('doubles them with it, and is as it was once it is as large', () => {
    const { now, thing, layer } = sized();
    const twice = grow(now, thing, 2);
    expect(widths(twice, layer)).toEqual([2, 4]);
    let tiny = now;
    for (let i = 0; i < 3; i++) tiny = grow(tiny, thing, 0.7);
    for (let i = 0; i < 3; i++) tiny = grow(tiny, thing, 1 / 0.7);
    const back = widths(tiny, layer) ?? [];
    expect(back[0]).toBeCloseTo(1, 6);
    expect(back[1]).toBeCloseTo(2, 6);
  });

  it('leaves them when that is off, moved, or set in the same edit', () => {
    const { now, thing, layer } = sized();
    const still = doing(now, layer, { do: 'scales', scales: false });
    expect(widths(grow(still, thing, 2), layer)).toEqual([1, 2]);
    const moved = after(
      now,
      editStepProps(now, thing, [['layer.placement', box(0.6)]]),
    );
    expect(widths(moved, layer)).toEqual([1, 2]);
  });

  it('keeps the lengths of every one in pixels when the photo is cropped', () => {
    const { now, layer } = sized();
    const step = own(now, layer);
    const cut = reframeStep(step, {
      from: { width: 1000, height: 1000 },
      to: { width: 500, height: 500 },
      at: { x: 0, y: 0 },
    });
    expect(layerStyle(cut.values)?.stroke?.map(({ width }) => width)).toEqual([
      2, 4,
    ]);
  });
});

it('settling with nothing that grows gives the photo as it is', () => {
  const { photo } = shapes(1);
  expect(settle(photo, { ...photo }).steps).toEqual(photo.steps);
});
