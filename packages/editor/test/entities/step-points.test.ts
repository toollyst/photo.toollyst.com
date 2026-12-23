import { layerTools } from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';

import { stepPoints } from '../../src/entities/photo';

const step = (toolId: string, values = {}) => ({ id: 's', toolId, values });
const said = (toolId: string, values = {}) =>
  stepPoints(step(toolId, values)).map(({ label, x, y }) => [label, x, y]);

describe('the places a layer lets be dragged on the photo', () => {
  test('a flare’s light, a spot and its aim, a lamp, the way the sun comes', () => {
    expect(said('layer:lens-flare', { x: 70 })).toEqual([
      ['Where the light is', 0.7, 0.3],
    ]);
    const [light, aim] = stepPoints(step('layer:lighting'));
    expect([light.x, light.y, aim.x, aim.y]).toEqual([0.3, 0.2, 0.5, 0.55]);
    expect(aim.line).toEqual({ x: 0.3, y: 0.2 });
    expect(aim.paths).toEqual(['layer.toX', 'layer.toY']);
    expect(said('layer:lighting', { light: 'point' })).toEqual([
      ['Where the light is', 0.3, 0.2],
    ]);
    const [sun, ...more] = stepPoints(
      step('layer:lighting', { light: 'infinite' }),
    );
    expect(more).toEqual([]);
    expect(sun.line).toBe('to-middle');
  });

  test('a distortion’s center, for the five that show one', () => {
    for (const method of ['spherize', 'pinch', 'twirl', 'zigzag', 'polar']) {
      expect(said('layer:distort', { method }), method).toEqual([
        ['Center of the effect', 0.5, 0.5],
      ]);
    }
    for (const method of ['wave', 'ripple', 'rectangular']) {
      expect(said('layer:distort', { method }), method).toEqual([]);
    }
  });

  test('no other layer has any yet', () => {
    expect(
      layerTools
        .filter(({ id }) => stepPoints(step(id)).length)
        .map(({ id }) => id)
        .sort(),
    ).toEqual(['layer:distort', 'layer:lens-flare', 'layer:lighting']);
  });
});
