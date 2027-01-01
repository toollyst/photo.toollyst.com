import { getLayerSpec, type LayerSpec } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  drawsVectors,
  isBendable,
  isCombinable,
  isRetouchStep,
  isShapeStep,
  RETOUCH_KINDS,
} from '../src';
import { add, EMPTY, layered, tools } from './fixtures';

/*
 * The edits ask a layer's spec what it can do, so a kind's capability
 * alone switches it on: no list of kinds here to edit.
 */

/** Runs with `patch` on `kind`'s spec, as if its folder declared it. */
function withSpec(kind: string, patch: Partial<LayerSpec>, run: () => void) {
  const spec = getLayerSpec(kind) as Record<string, unknown> | undefined;
  if (!spec) throw new Error(`no ${kind}`);
  const before = { ...spec };
  Object.assign(spec, patch);
  try {
    run();
  } finally {
    for (const key of Object.keys(patch)) {
      if (key in before) spec[key] = before[key];
      else delete spec[key];
    }
  }
}

describe('drawsVectors', () => {
  it('is not offered for a color fill alone, though SVG keeps it as vectors', () => {
    // A fill is a tint over the photo: the file would be the photo and a rectangle.
    expect(drawsVectors(add(EMPTY, 'layer:fill'))).toBe(false);
    expect(drawsVectors(add(EMPTY, 'layer:path'))).toBe(true);
    expect(drawsVectors(add(EMPTY, 'layer:live-paint'))).toBe(true);
  });

  it('follows the outline a kind declares', () => {
    withSpec(
      'fill',
      { outline: () => ({ path: [], fillRule: 'nonzero' }) },
      () => {
        expect(drawsVectors(add(EMPTY, 'layer:fill'))).toBe(true);
      },
    );
  });
});

describe('outlines', () => {
  it('make every shape but a line one to combine and convert', () => {
    for (const kind of [
      'rect',
      'ellipse',
      'polygon',
      'star',
      'arrow',
      'bubble',
    ]) {
      const { photo, id } = layered(EMPTY, 'layer:shape', {
        values: { shape: kind },
      });
      const step = photo.steps.find((each) => each.id === id);
      expect(isCombinable(step), kind).toBe(true);
      expect(isShapeStep(step), kind).toBe(true);
    }
    const { photo, id } = layered(EMPTY, 'layer:path');
    // A path is one already.
    expect(isShapeStep(photo.steps.find((each) => each.id === id))).toBe(false);
  });

  it('come from the spec', () => {
    const { photo, id } = layered(EMPTY, 'layer:text');
    const step = photo.steps.find((each) => each.id === id);
    expect(isShapeStep(step)).toBe(false);
    withSpec(
      'text',
      {
        outline: () => ({
          path: [
            {
              closed: true,
              points: [
                { x: 0, y: 0 },
                { x: 1, y: 1 },
              ],
            },
          ],
          fillRule: 'nonzero',
        }),
      },
      () => {
        expect(isShapeStep(step)).toBe(true);
        expect(isCombinable(step)).toBe(true);
      },
    );
  });
});

describe('flags', () => {
  it('give content a layer of its own', () => {
    expect(tools(add(EMPTY, 'layer:tone'))).toEqual(['layer:tone']);
    withSpec('tone', { content: true }, () => {
      expect(tools(add(EMPTY, 'layer:tone'))).toEqual([
        BOARD_TOOL,
        'layer:tone',
      ]);
    });
  });

  it('bend pictures', () => {
    const { photo, id } = layered(EMPTY, 'layer:shape');
    expect(isBendable(photo, id)).toBe(false);
    withSpec('shape', { picture: true }, () => {
      expect(isBendable(photo, id)).toBe(true);
    });
  });

  it('tell retouching layers', () => {
    expect(RETOUCH_KINDS).toEqual([
      'clone',
      'heal',
      'inpaint',
      'patch',
      'dodge',
      'rub',
    ]);
    expect(isRetouchStep({ toolId: 'layer:sharpen' })).toBe(false);
    withSpec('sharpen', { retouch: true }, () => {
      expect(isRetouchStep({ toolId: 'layer:sharpen' })).toBe(true);
    });
  });
});
