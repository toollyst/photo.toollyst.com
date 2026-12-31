import type { SymbolInstance } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  applySymbolism,
  type PhotoDocument,
  SYMBOLS_TOOL,
  sprayLayerSymbols,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };
const across = Array.from({ length: 30 }, (_, i) => ({
  x: 0.1 + (0.8 * i) / 29,
  y: 0.5,
}));

const instancesOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.values
    .instances as SymbolInstance[];

describe('the Symbol Sprayer', () => {
  it('sprays a new set of copies of a layer, then more into it', () => {
    const star = layered(EMPTY, 'layer:shape', {
      values: { shape: 'star', fill: '#ffcc00' },
    });
    const made = sprayLayerSymbols(
      star.photo,
      { of: star.id, points: across, size: 10, density: 4 },
      [],
      FRAME,
    );
    const photo = after(star.photo, made);
    const set = photo.steps.find((step) => step.toolId === SYMBOLS_TOOL);
    expect(set?.values.brushArt).toBe(star.id);
    expect(set?.groupId).toBeDefined();
    const first = instancesOf(photo, set?.id ?? '');
    expect(first.length).toBeGreaterThan(10);
    // Half the brush: 5% of the shorter side, as % of the box's (the picture's).
    expect(first[0].size).toBeCloseTo(5, 3);
    const more = after(
      photo,
      sprayLayerSymbols(
        photo,
        { of: '', points: across.slice(0, 5), size: 10 },
        [],
        FRAME,
        set?.id,
      ),
    );
    expect(instancesOf(more, set?.id ?? '').length).toBeGreaterThan(
      first.length,
    );
    expect(
      sprayLayerSymbols(
        star.photo,
        { of: 'nope', points: across, size: 10 },
        [],
        FRAME,
      ),
    ).toBeNull();
  });

  it('a symbolism stroke changes the copies under it, one undo', () => {
    const star = layered(EMPTY, 'layer:shape');
    const photo = after(
      star.photo,
      sprayLayerSymbols(
        star.photo,
        { of: star.id, points: across, size: 10 },
        [],
        FRAME,
      ),
    );
    const set = photo.steps.find((step) => step.toolId === SYMBOLS_TOOL);
    const id = set?.id ?? '';
    const sized = applySymbolism(
      photo,
      id,
      'size',
      { points: across, size: 40, intensity: 10 },
      FRAME,
    );
    expect(sized?.label).toBe('Size symbols');
    const bigger = instancesOf(after(photo, sized), id);
    expect(bigger[0].size).toBeGreaterThan(instancesOf(photo, id)[0].size);
    const removed = after(
      photo,
      applySymbolism(photo, id, 'remove', { points: across, size: 40 }, FRAME),
    );
    expect(instancesOf(removed, id)).toEqual([]);
    // Far from them all: nothing to do.
    expect(
      applySymbolism(
        photo,
        id,
        'spin',
        { points: [{ x: 0.5, y: 0.05 }], size: 1 },
        FRAME,
      ),
    ).toBeNull();
  });
});
