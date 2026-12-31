import { describe, expect, test } from 'vitest';

import {
  applyComp,
  changeComp,
  compMissing,
  compNow,
  type Edit,
  editStepProps,
  insertStep,
  type LayerComp,
  moveComp,
  type PhotoDocument,
  readDocument,
  removeComp,
  removeLayers,
  removeStep,
  resizeCanvas,
  saveComp,
  savedDocument,
  settleOn,
  toggleStep,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const box = (x: number) => ({
  x,
  y: 0.1,
  width: 0.2,
  height: 0.2,
  rotation: 0,
});

describe('layer comps', () => {
  const first = layered(EMPTY, 'layer:shape', {
    values: { placement: box(0.1) },
  });
  const second = layered(first.photo, 'layer:shape', {
    values: { placement: box(0.5) },
  });
  const photo = second.photo;
  const stepOf = (doc: typeof photo, id: string) =>
    doc.steps.find((step) => step.id === id);

  test('brings back what was shown, where and how it looked', () => {
    const saved = saveComp(photo, { name: 'Version A' });
    let now = after(photo, saved);
    expect(now.comps?.[0]).toMatchObject({
      id: saved.result,
      name: 'Version A',
    });
    // Changed since: hidden, moved, faded, given a shadow.
    now = after(
      now,
      toggleStep(
        now,
        now.steps.findIndex((s) => s.id === first.id),
      ),
    );
    now = after(
      now,
      editStepProps(now, second.id, [
        ['layer.placement', box(0.7)],
        ['layer.opacity', 40],
        ['layer.styleShadow', true],
      ]),
    );
    const back = after(now, applyComp(now, saved.result));
    expect(stepOf(back, first.id)?.enabled).toBe(true);
    expect(stepOf(back, second.id)?.values).toMatchObject({
      placement: box(0.5),
      opacity: 100,
    });
    expect(stepOf(back, second.id)?.values.styleShadow).toBeUndefined();
    expect(applyComp(back, saved.result)).toBeNull();
  });

  test('only what it uses; updated, renamed, removed; kept in the file', () => {
    const saved = saveComp(photo, {
      name: 'Places',
      uses: { visibility: false, appearance: false },
    });
    let now = after(photo, saved);
    now = after(
      now,
      toggleStep(
        now,
        now.steps.findIndex((s) => s.id === first.id),
      ),
    );
    now = after(
      now,
      editStepProps(now, second.id, [['layer.placement', box(0.7)]]),
    );
    const back = after(now, applyComp(now, saved.result));
    expect(stepOf(back, first.id)?.enabled).toBe(false);
    expect(stepOf(back, second.id)?.values.placement).toEqual(box(0.5));
    // Made again from now: the move stays.
    const updated = after(
      now,
      changeComp(now, saved.result, { update: true, name: 'Moved' }),
    );
    expect(applyComp(updated, saved.result)).toBeNull();
    const read = readDocument(
      JSON.parse(JSON.stringify(savedDocument(updated))),
    );
    expect(read.comps).toEqual(updated.comps);
    const gone = after(updated, removeComp(updated, saved.result));
    expect(gone.comps).toBeUndefined();
  });
});

describe('what a comp keeps of a layer', () => {
  const canvas = { width: 1000, height: 1000 };
  const values = (doc: PhotoDocument, id: string) =>
    doc.steps.find((step) => step.id === id)?.values ?? {};
  const shape = layered(EMPTY, 'layer:shape', {
    values: { placement: box(0.5), fill: '#ff0000' },
  });
  const words = layered(shape.photo, 'layer:text', {
    values: { text: 'Hello', placement: box(0.1) },
  });
  const color = layered(words.photo, 'layer:adjust', {
    values: { exposure: 1 },
  });

  test('its colors and settings, not its words or its mask', () => {
    const saved = saveComp(color.photo);
    let now = after(color.photo, saved);
    now = after(
      now,
      editStepProps(now, shape.id, [
        ['layer.fill', '#0000ff'],
        ['layer.radius', 12],
        ['layer.maskFeather', 33],
      ]),
    );
    now = after(now, editStepProps(now, color.id, [['layer.exposure', 0]]));
    now = after(now, editStepProps(now, words.id, [['layer.text', 'Bye']]));
    const back = after(now, applyComp(now, saved.result));
    expect(values(back, shape.id)).toMatchObject({
      fill: '#ff0000',
      radius: values(color.photo, shape.id).radius ?? 0,
      maskFeather: 33,
    });
    expect(values(back, color.id).exposure).toBe(1);
    expect(values(back, words.id).text).toBe('Bye');
    expect(applyComp(back, saved.result)).toBeNull();
  });

  test('only what is not as the layer starts is written down', () => {
    const now = after(color.photo, saveComp(color.photo));
    expect(now.comps?.[0].appearance[color.id]).toEqual({ exposure: 1 });
    expect(JSON.stringify(now.comps).length).toBeLessThan(1500);
  });

  test('a layer gone since is told by its name', () => {
    const saved = saveComp(color.photo);
    const now = after(color.photo, saved);
    expect(compMissing(now, now.comps?.[0] as LayerComp)).toEqual([]);
    const gone = after(now, removeLayers(now, [words.id]));
    expect(compMissing(gone, gone.comps?.[0] as LayerComp)).toEqual(['Text']);
    // Taken off its layer, which stays.
    const at = now.steps.findIndex(({ id }) => id === shape.id);
    const off = after(now, removeStep(now, at));
    expect(compMissing(off, off.comps?.[0] as LayerComp)).toEqual(['Shape']);
  });

  test('a crop, a turn and a mirror leave what a comp keeps on the photo', () => {
    const saved = saveComp(shape.photo);
    let now = after(shape.photo, saved);
    // Somewhere else and another size since.
    now = after(
      now,
      editStepProps(now, shape.id, [
        ['layer.placement', { ...box(0.2), width: 0.4 }],
      ]),
    );
    const cropped = settleOn(
      now,
      insertStep(now, {
        toolId: 'layer:crop',
        index: 0,
        others: [],
        values: { area: { x: 0.25, y: 0, width: 0.5, height: 1 } },
      }) as Edit<unknown>,
      canvas,
    );
    const back = after(cropped, applyComp(cropped, saved.result));
    // It was at 0.5 of the photo, 0.2 wide: half of it is cut away, a quarter from the left.
    expect(values(back, shape.id).placement).toMatchObject({
      x: 0.5,
      width: 0.4,
      height: 0.2,
    });
    // The crop itself is no layer: a comp doesn't take it off.
    expect(back.steps.some(({ toolId }) => toolId === 'layer:crop')).toBe(true);
  });

  test('a larger canvas and one more page leave it on the picture too', () => {
    const saved = saveComp(shape.photo);
    let now = after(shape.photo, saved);
    now = after(
      now,
      editStepProps(now, shape.id, [['layer.placement', box(0.2)]]),
    );
    const larger = settleOn(
      now,
      resizeCanvas(now, canvas, {
        width: 2000,
        height: 1000,
        anchor: 'top-left',
      }) as Edit<unknown>,
      canvas,
    );
    const back = after(larger, applyComp(larger, saved.result));
    // At 500 px of 1000, 200 wide: on 2000 the same pixels.
    expect(values(back, shape.id).placement).toMatchObject({
      x: 0.25,
      y: 0.1,
      width: 0.1,
      height: 0.2,
    });
  });

  test('put in another order; which one the layers are as', () => {
    const one = saveComp(shape.photo, { name: 'One' });
    let now = after(shape.photo, one);
    now = after(now, editStepProps(now, shape.id, [['layer.fill', '#0000ff']]));
    expect(compNow(now)).toBe(null);
    const two = saveComp(now, { name: 'Two' });
    now = after(now, two);
    expect(compNow(now)).toBe(two.result);
    now = after(now, moveComp(now, two.result, 0));
    expect(now.comps?.map(({ name }) => name)).toEqual(['Two', 'One']);
    expect(moveComp(now, two.result, -3)).toBe(null);
    now = after(now, applyComp(now, one.result));
    expect(compNow(now)).toBe(one.result);
  });

  test('one from before brings back what it had and leaves the rest', () => {
    const now = after(shape.photo, saveComp(shape.photo));
    const [{ whole: _, names: __, ...comp }] = now.comps as LayerComp[];
    const old = {
      ...now,
      comps: [{ ...comp, appearance: { [shape.id]: { opacity: 60 } } }],
    };
    const blue = after(
      old,
      editStepProps(old, shape.id, [['layer.fill', '#0000ff']]),
    );
    const back = after(blue, applyComp(blue, comp.id));
    expect(values(back, shape.id)).toMatchObject({
      fill: '#0000ff',
      opacity: 60,
    });
  });
});
