import { describe, expect, it } from 'vitest';

import { fillOf } from '../../src/core/paint/paint-geometry';
import {
  fillHandles,
  fillHandleValues,
  type GradientHandles,
  layerHandles,
  layerHandleValues,
} from '../../src/layers/gradient-handles';

const BOX = { width: 400, height: 200 };

/** Every number of the handles, close to those expected. */
const close = (made: GradientHandles | null, to: Partial<GradientHandles>) => {
  for (const key of ['from', 'to', 'focus'] as const) {
    const want = to[key];
    if (!want) continue;
    expect(made?.[key]?.x, `${key}.x`).toBeCloseTo(want.x, 1);
    expect(made?.[key]?.y, `${key}.y`).toBeCloseTo(want.y, 1);
  }
};

describe('a gradient by its line', () => {
  it('runs a linear fill between two places, where the canvas draws it', () => {
    const line: GradientHandles = {
      kind: 'linear',
      from: { x: -100, y: 0 },
      to: { x: 50, y: 0 },
    };
    const values = { fillStyle: 'gradient', ...fillHandleValues(line, BOX) };
    expect(values).toMatchObject({
      fillAngle: 0,
      fillFrom: 25,
      fillTo: 62.5,
    });
    close(fillHandles(values, BOX), line);
    const fill = fillOf(
      { ...values, fill: '#000000', fillEnd: '#ffffff', fillAngle: 0 },
      BOX.width,
      BOX.height,
    );
    expect(fill).toMatchObject({ type: 'linear', x1: -100, x2: 50 });
    // Turned, and one end past the box.
    const turned: GradientHandles = {
      kind: 'linear',
      from: { x: -90, y: -120 },
      to: { x: 30, y: 40 },
    };
    close(
      fillHandles(
        { fillStyle: 'gradient', ...fillHandleValues(turned, BOX) },
        BOX,
      ),
      turned,
    );
  });

  it('puts a radial fill’s middle, size and first color, never past its edge', () => {
    const line: GradientHandles = {
      kind: 'around',
      from: { x: 40, y: -20 },
      to: { x: 140, y: -20 },
      focus: { x: 60, y: -40 },
    };
    const values = { fillStyle: 'radial', ...fillHandleValues(line, BOX) };
    expect(values).toMatchObject({
      fillCenterX: 60,
      fillCenterY: 40,
      fillRadius: 50,
    });
    close(fillHandles(values, BOX), line);
    const far = fillHandleValues({ ...line, focus: { x: 900, y: -20 } }, BOX);
    expect(far.fillFocusX).toBe(99);
    // A place up or down from the middle is as good a handle.
    expect(
      fillHandleValues({ ...line, to: { x: 40, y: 30 } }, BOX).fillRadius,
    ).toBe(50);
  });

  it('has none for a plain fill', () => {
    expect(fillHandles({ fillStyle: 'solid' }, BOX)).toBeNull();
  });

  it('goes both ways for every shape of a gradient layer', () => {
    const from = { x: -60, y: 30 };
    const to = { x: 80, y: -40 };
    for (const shape of ['linear', 'reflected', 'diamond']) {
      const kind = shape === 'linear' ? 'linear' : 'turned';
      const values = {
        shape,
        ...layerHandleValues({ shape }, { kind, from, to }, BOX),
      };
      close(layerHandles(values, BOX), { from, to });
    }
    const radial = {
      shape: 'radial',
      ...layerHandleValues(
        { shape: 'radial' },
        { kind: 'around', from, to },
        BOX,
      ),
    };
    const made = layerHandles(radial, BOX);
    close(made, { from });
    expect(Math.hypot(made.to.x - from.x, made.to.y - from.y)).toBeCloseTo(
      Math.hypot(140, 70),
      1,
    );
    const turned = layerHandleValues(
      { shape: 'angle' },
      { kind: 'angle', from, to: { x: from.x + 10, y: from.y } },
      BOX,
    );
    expect(turned).toMatchObject({ angle: 90 });
    expect(turned).not.toHaveProperty('reach');
  });
});
