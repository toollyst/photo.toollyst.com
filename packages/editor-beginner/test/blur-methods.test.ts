import { layerVariants } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import { ADD_TABS } from '../src/features/add-items';
import { blurPart } from '../src/features/blur';
import { METHOD_GROUPS } from '../src/shared/model/stage/blur';

/* Every way to blur, where it is picked: by what it is for, and in the Add sheet. */

const methods = layerVariants('blur').map(({ value }) => value);

describe('the ways to blur', () => {
  it('are each under one heading, once', () => {
    const picked = METHOD_GROUPS.flatMap((group) => group.methods);
    expect([...picked].sort()).toEqual([...methods].sort());
    expect(METHOD_GROUPS).toHaveLength(4);
  });

  it('are each a tile of the Effects, once, by a name that says it blurs', () => {
    const tiles = ADD_TABS.flatMap(({ id, items }) =>
      items.flatMap((item) => (item.kind === 'blur' ? [{ id, item }] : [])),
    );
    expect(tiles.map(({ item }) => item.id).sort()).toEqual(
      methods.map((method) => `effect:blur:${method}`).sort(),
    );
    expect(new Set(tiles.map(({ id }) => id))).toEqual(new Set(['effects']));
    for (const { item } of tiles) {
      expect(item.name, item.id).toMatch(/blur|Tilt-shift|Average color/i);
    }
    // One takes a model: no picture of it is drawn for a look at the sheet.
    expect(
      tiles.filter(({ item }) => !item.preview).map(({ item }) => item.id),
    ).toEqual(['effect:blur:depth']);
  });

  it('leaves the form what it doesn’t show itself', () => {
    expect(blurPart.omit).toContain('method');
    expect(blurPart.omit).not.toContain('radius');
  });
});
