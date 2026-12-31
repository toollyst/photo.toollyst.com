import { describe, expect, it } from 'vitest';

import {
  addLayer,
  artworkFor,
  layBrushArt,
  type PhotoDocument,
  settle,
} from '../../src';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const add = (photo: PhotoDocument, toolId: string, name: string) => {
  const edit = addLayer(
    { ...photo, selection: { kind: 'output' } },
    { toolId, name, values: {} },
    [],
  );
  if (!edit) throw new Error('nothing was added');
  return { photo: settle(photo, edit), id: edit.result };
};

describe('a layer as an outline’s brush', () => {
  const leaf = add(EMPTY, 'layer:shape', 'Leaf');
  const { photo, id } = add(leaf.photo, 'layer:path', 'Vine');
  const [art] = artworkFor(photo, id);
  const enabled = (now: PhotoDocument) => now.groups[art.id].enabled;

  it('is drawn along it, and hidden where it was', () => {
    expect(art.name).toBe('Leaf');
    const edit = layBrushArt(photo, id, 'brushArt', art.id);
    if (!edit) throw new Error('no edit');
    const laid = settle(photo, edit);
    expect(laid.steps.find((step) => step.id === id)?.values.brushArt).toBe(
      art.id,
    );
    expect(enabled(photo)).toBe(true);
    expect(enabled(laid)).toBe(false);

    const off = layBrushArt(laid, id, 'brushArt', null);
    if (!off) throw new Error('no edit');
    const back = settle(laid, off);
    expect(back.steps.find((step) => step.id === id)?.values.brushArt).toBe('');
    expect(enabled(back)).toBe(true);
  });

  it('stays hidden while another tile still draws it', () => {
    let now = photo;
    for (const key of ['brushArt', 'brushEndTile'] as const) {
      const edit = layBrushArt(now, id, key, art.id);
      if (!edit) throw new Error('no edit');
      now = settle(now, edit);
    }
    const off = layBrushArt(now, id, 'brushArt', null);
    if (!off) throw new Error('no edit');
    expect(enabled(settle(now, off))).toBe(false);
  });

  it('is nothing to do for what is there already', () => {
    expect(layBrushArt(photo, id, 'brushArt', null)).toBeNull();
  });
});
