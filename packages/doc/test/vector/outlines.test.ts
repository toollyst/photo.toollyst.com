import { pathExtent } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import { layerLines, linesToLoad, toggleStep } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 400, height: 200 };
const at = (x: number, y: number, size: number) => ({
  placement: { x, y, width: size, height: size * 2, rotation: 0 },
});

describe('the layers as lines', () => {
  it('a shape by its own line, whatever it is painted with; a hidden one not at all', () => {
    const { photo, id } = layered(EMPTY, 'layer:shape', {
      values: {
        ...at(0.25, 0.25, 0.25),
        shape: 'ellipse',
        stroke: '#ff0000',
        strokeWidth: 20,
      },
    });
    const [line, ...more] = layerLines(photo, FRAME);
    expect(more).toEqual([]);
    expect(line.stepId).toBe(id);
    const { x, y, width, height } = pathExtent(line.path);
    expect([x, y, width, height].map(Math.round)).toEqual([100, 50, 100, 100]);
    const hidden = after(
      photo,
      toggleStep(
        photo,
        photo.steps.findIndex((step) => step.id === id),
      ),
    );
    expect(layerLines(hidden, FRAME)).toEqual([]);
  });

  it('text by its box until its letters are loaded', () => {
    const { photo, id } = layered(EMPTY, 'layer:text', {
      values: { text: 'Hi', position: 'free', ...at(0.1, 0.1, 0.2) },
    });
    expect(layerLines(photo, FRAME)).toMatchObject([{ stepId: id, box: true }]);
    expect(linesToLoad(photo, FRAME).map(({ step }) => step.id)).toEqual([id]);
  });

  it('a correction has none', () => {
    const { photo } = layered(EMPTY, 'layer:adjust', {
      values: { exposure: 1 },
    });
    expect(layerLines(photo, FRAME)).toEqual([]);
  });
});
