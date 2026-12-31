import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const documentOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

const COUNT = {
  photoId: null,
  group: null,
  points: null,
  number: null,
  name: null,
  color: null,
  visible: null,
  marker: null,
  label: null,
  remove: null,
};

describe('measuring for agents', () => {
  test('the ruler and a selection, in the photo’s units', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    await call('guides', {
      photoId: null,
      guides: null,
      layout: null,
      ids: null,
      grid: null,
      settings: { units: 'in', ppi: 100 },
      perspective: null,
      action: 'settings',
    });
    // The window's canvas is 1600 × 1200.
    const ruler = await call('measure', {
      photoId: null,
      line: { from: { x: 0, y: 0 }, to: { x: 0.375, y: 0.4 } },
      selection: null,
    });
    expect(ruler.data.line).toEqual({
      dx: 6,
      dy: 4.8,
      length: 7.684,
      angle: -38.66,
      unit: 'in',
    });
    await call('select_area', {
      photoId: null,
      xy: [0, 0, 0.5, 0.5],
      tolerance: null,
      contiguous: null,
      layerId: null,
      range: null,
      colors: null,
      strokes: null,
      channel: null,
      mask: null,
      people: null,
      kind: 'rect',
      how: 'replace',
    });
    const area = await call('measure', {
      photoId: null,
      line: null,
      selection: true,
    });
    expect(area.data.selection).toMatchObject({
      area: 48,
      perimeter: 28,
      unit: 'in',
      bounds: { width: 8, height: 6 },
    });
    await expect(
      call('measure', { photoId: null, line: null, selection: null }),
    ).rejects.toThrow('Say a `line`');
  });

  test('counts marks in groups; straightens the canvas', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const added = await call('count', {
      ...COUNT,
      action: 'add',
      points: [
        { x: 100, y: 100 },
        { x: 200, y: 150 },
      ],
    });
    expect(added.data.numbers).toEqual([1, 2]);
    await call('count', {
      ...COUNT,
      action: 'remove',
      group: 'Count Group 1',
      number: 1,
    });
    expect(documentOf(window)?.layout?.counts?.[0].points).toEqual([
      { x: 200, y: 150 },
    ]);
    const turned = await call('straighten', {
      photoId: null,
      from: { x: 0, y: 0.6 },
      to: { x: 1, y: 0.5 },
    });
    expect(turned.data.turned).toBeCloseTo(4.29, 1);
    const step = documentOf(window)?.steps.find(
      (each) => each.toolId === 'layer:transform',
    );
    expect(step?.values.angle).toBeCloseTo(4.29, 1);
  });

  test('levels the photo by its own lines, stands its walls up, and turns it as it is seen', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const valuesOf = (toolId: string) =>
      documentOf(window)?.steps.find((step) => step.toolId === toolId)?.values;
    const leveled = await call('straighten', { photoId: null, by: 'level' });
    expect(leveled.data).toMatchObject({ changed: true, turned: -2 });
    expect(valuesOf('layer:transform')?.angle).toBe(-2);
    const again = await call('straighten', { photoId: null, by: 'level' });
    expect(again.data).toMatchObject({ changed: false });
    await call('straighten', { photoId: null, by: 'left' });
    await call('straighten', { photoId: null, by: 'flip-horizontal' });
    // On its side the other mirror is the one seen, and it leans the other way.
    expect(valuesOf('layer:transform')).toMatchObject({
      rotate: 270,
      flipV: true,
      angle: 2,
    });
    const upright = await call('straighten', {
      photoId: null,
      by: 'upright',
    });
    expect(upright.data).toMatchObject({ changed: true });
    // On its side, walls stand up by the keystone that is across the photo.
    expect(valuesOf('layer:lens-correction')).toMatchObject({
      horizontal: -20,
      vertical: 0,
      upright: 'off',
      constrain: true,
    });
    await expect(
      call('straighten', {
        photoId: null,
        by: 'level',
        from: { x: 0, y: 0 },
        to: { x: 1, y: 0 },
      }),
    ).rejects.toThrow('Say a line');
    await expect(call('straighten', { photoId: null })).rejects.toThrow(
      'Say a line',
    );
  });

  test('says when no line is clear enough, the photo as it was', async () => {
    const window = createMemoryWindow();
    window.level = async () => ({ problem: 'none' });
    const { call } = await connectAgent(window, 'auto');
    const said = await call('straighten', { photoId: null, by: 'level' });
    expect(said.data.changed).toBe(false);
    expect(said.data.note).toContain('no line in the photo');
    expect(documentOf(window)?.steps).toEqual([]);
  });

  test('keeps what it measured with the photo, in a real length, as a table', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const say = (given: Record<string, unknown>) =>
      call('measurements', { photoId: null, ...given });
    await say({
      action: 'scale',
      scale: { pixels: 160, length: 1, unit: 'm' },
    });
    // The window's canvas is 1600 × 1200.
    await say({
      action: 'line',
      from: { x: 0, y: 0 },
      to: { x: 0.5, y: 0 },
      name: 'Wall',
    });
    const part = {
      area: 25600,
      perimeter: 640,
      circularity: 0.785,
      bounds: { x: 0, y: 0, width: 160, height: 160 },
      center: { x: 80, y: 60 },
    };
    await expect(say({ action: 'parts' })).rejects.toThrow(
      /Nothing is selected/,
    );
    window.measuredArea = {
      whole: part,
      parts: [part, { ...part, center: { x: 400, y: 300 } }],
    };
    const { data } = await say({ action: 'parts' });
    expect(data.records).toMatchObject([
      { name: 'Wall', of: 'line', unit: 'm', values: { length: 5, angle: 0 } },
      { name: 'Part 1', values: { area: 1, perimeter: 4, width: 1 } },
      { name: 'Part 2', of: 'part' },
    ]);
    const [, second] = data.records as { id: string }[];
    const left = await say({ action: 'remove', ids: [second.id] });
    expect(left.data.records).toHaveLength(2);
    const table = await say({ action: 'list', csv: true });
    expect(String(table.data.csv).split('\r\n')[1]).toMatch(/^Wall,5,/);

    // A mark on each place of the selection.
    const counted = await call('count', { ...COUNT, action: 'places' });
    expect(counted.data.numbers).toEqual([1, 2]);
    expect(documentOf(window)?.layout?.counts?.[0].points).toEqual([
      { x: 80, y: 60 },
      { x: 400, y: 300 },
    ]);
    await say({ action: 'counts' });
    expect(documentOf(window)?.layout?.records?.at(-1)).toMatchObject({
      of: 'count',
      values: { count: 2 },
    });
  });
});
