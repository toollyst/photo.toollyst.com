import { describe, expect, it } from 'vitest';

import { setThreeD } from '../src';
import { add, after, EMPTY } from './fixtures';

describe('3D', () => {
  it('makes a shape a 3D object and takes it off, one undo each', () => {
    const photo = add(EMPTY, 'layer:shape', { values: { fill: '#ff0000' } });
    const shape = photo.steps.find((step) => step.toolId === 'layer:shape');
    if (!shape) throw new Error('no shape');
    const made = setThreeD(photo, shape.id, {
      kind: 'extrude',
      Depth: 20,
      RotateY: 30,
      Cap: false,
    });
    expect(made?.label).toBe('3D');
    const done = after(photo, made);
    const values = done.steps.find((step) => step.id === shape.id)?.values;
    expect(values).toMatchObject({
      threeD: 'extrude',
      threeDDepth: 20,
      threeDRotateY: 30,
      threeDCap: false,
    });
    expect(setThreeD(done, shape.id, { kind: 'extrude', Depth: 20 })).toBe(
      null,
    );
    const off = after(done, setThreeD(done, shape.id, null));
    expect(off.steps.find((step) => step.id === shape.id)?.values.threeD).toBe(
      'none',
    );
  });

  it('takes nothing that is not a shape or path', () => {
    const photo = add(EMPTY, 'layer:text');
    const text = photo.steps.find((step) => step.toolId === 'layer:text');
    expect(setThreeD(photo, String(text?.id), { kind: 'plane' })).toBeNull();
  });
});
