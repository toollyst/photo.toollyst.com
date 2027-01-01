import { layerTools } from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';

import { stepPlaces } from '../../src/entities/photo';

const step = (toolId: string, values = {}) => ({ id: 's', toolId, values });
const points = (toolId: string, values = {}) =>
  stepPlaces(step(toolId, values)).flatMap((place) =>
    place.type === 'point' ? [place] : [],
  );
const said = (toolId: string, values = {}) =>
  points(toolId, values).map(({ label, x, y }) => [label, x, y]);

describe('the places a layer lets be dragged on the photo', () => {
  test('a flare’s light, a spot and its aim, a lamp, the way the sun comes', () => {
    expect(said('layer:lens-flare', { x: 70 })).toEqual([
      ['Where the light is', 0.7, 0.3],
    ]);
    const [light, aim] = points('layer:lighting');
    expect([light.x, light.y, aim.x, aim.y]).toEqual([0.3, 0.2, 0.5, 0.55]);
    expect(aim.line).toEqual({ x: 0.3, y: 0.2 });
    expect(aim.paths).toEqual(['layer.toX', 'layer.toY']);
    expect(said('layer:lighting', { light: 'point' })).toEqual([
      ['Where the light is', 0.3, 0.2],
    ]);
    const [sun, ...more] = points('layer:lighting', { light: 'infinite' });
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

  test('a blur’s, by what it is: each way of blurring its own, or none', () => {
    const blur = (method: string, more = {}) =>
      stepPlaces(step('layer:blur', { method, ...more }));
    expect(blur('tilt-shift', { centerX: 30, focus: 12 })).toEqual([
      {
        type: 'zone',
        label: 'Sharp band',
        paths: ['layer.centerX', 'layer.centerY'],
        props: {
          angle: 'layer.angle',
          sharp: 'layer.focus',
          fade: 'layer.fade',
        },
        x: 0.3,
        y: 0.5,
        angle: 0,
        sharp: 12,
        fade: 20,
      },
    ]);
    const kinds = (method: string, more = {}) =>
      blur(method, more).map(({ type }) => type);
    expect(kinds('iris')).toEqual(['zone']);
    expect(kinds('motion')).toEqual(['way']);
    expect(kinds('spin')).toEqual(['turn']);
    expect(kinds('zoom')).toEqual(['point']);
    expect(kinds('field')).toEqual(['pins']);
    const [line] = blur('path', { centered: false });
    expect(line.type === 'path' && line.oneWay).toBe(true);
    for (const method of [
      'gaussian',
      'box',
      'surface',
      'smart',
      'average',
      'lens',
      'depth',
    ]) {
      expect(kinds(method), method).toEqual([]);
    }
  });

  test('an ellipse’s piece: where it begins and ends, and no other shape’s', () => {
    const arcs = (values: object) =>
      stepPlaces(step('layer:shape', values)).filter(
        ({ type }) => type === 'arc',
      );
    expect(arcs({ shape: 'ellipse', pieStart: 30, pieEnd: 120 })).toMatchObject(
      [
        {
          start: 30,
          end: 120,
          props: { start: 'layer.pieStart', end: 'layer.pieEnd' },
        },
      ],
    );
    expect(arcs({ shape: 'rect' })).toEqual([]);
  });

  test('no other layer has any yet', () => {
    expect(
      layerTools
        .filter(({ id }) =>
          ['', 'tilt-shift'].some(
            (method) => stepPlaces(step(id, method ? { method } : {})).length,
          ),
        )
        .map(({ id }) => id)
        .sort(),
    ).toEqual([
      'layer:blur',
      'layer:dimension',
      'layer:distort',
      'layer:flame',
      'layer:lens-flare',
      'layer:lighting',
      'layer:repeat',
      'layer:shape',
    ]);
  });
});
