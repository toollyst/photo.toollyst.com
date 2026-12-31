import { describe, expect, it } from 'vitest';

import {
  artworkFor,
  expandAppearance,
  layArt,
  setThreeD,
  takesThreeD,
  thenEdit,
} from '../../src';
import { add, after, EMPTY } from '../fixtures';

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

describe('a layer laid on a 3D object', () => {
  const withThree = () => {
    let photo = add(EMPTY, 'layer:shape', {
      values: { shape: 'star' },
    });
    photo = add(photo, 'layer:text', { values: { text: 'Label' } });
    photo = add(photo, 'layer:shape', {
      values: { threeD: 'extrude' },
    });
    const box = photo.steps.find((step) => step.values.threeD === 'extrude');
    if (!box) throw new Error('no box');
    return { photo, box };
  };
  const shownOf = (photo: typeof EMPTY, id: string) =>
    photo.groups[id]?.enabled;

  it('is any other layer, the one on top first', () => {
    const { photo, box } = withThree();
    const others = artworkFor(photo, box.id);
    expect(others).toHaveLength(2);
    expect(others.map(({ id }) => id)).not.toContain(box.groupId);
    expect(others[0].name).toBe('Text');
  });

  it('hides where it lay, and shows again when it is taken off, one undo each', () => {
    const { photo, box } = withThree();
    const [text, star] = artworkFor(photo, box.id);
    const on = after(photo, layArt(photo, box.id, 'front', text.id));
    const values = (now: typeof photo) =>
      now.steps.find((step) => step.id === box.id)?.values;
    expect(values(on)?.threeDArt).toBe(text.id);
    expect(shownOf(on, text.id)).toBe(false);
    expect(on.selection).toEqual(photo.selection);
    // Another in its place: the first is back on the photo.
    const next = after(on, layArt(on, box.id, 'front', star.id));
    expect([shownOf(next, text.id), shownOf(next, star.id)]).toEqual([
      true,
      false,
    ]);
    // One on both its front and its side stays hidden until off both.
    const both = after(next, layArt(next, box.id, 'side', star.id));
    const half = after(both, layArt(both, box.id, 'front', null));
    expect(shownOf(half, star.id)).toBe(false);
    const off = after(half, layArt(half, box.id, 'side', null));
    expect(shownOf(off, star.id)).toBe(true);
    expect(layArt(off, box.id, 'side', null)).toBeNull();
  });

  it('needs a 3D object', () => {
    const { photo } = withThree();
    const star = photo.steps.find((step) => step.values.shape === 'star');
    expect(takesThreeD(star)).toBe(true);
    expect(layArt(photo, String(star?.id), 'front', 'x')).toBeNull();
  });
});

describe('a flow with one more edit', () => {
  it('makes both one edit, with what the flow gave', () => {
    const photo = add(EMPTY, 'layer:shape');
    const [shape] = photo.steps.filter((s) => s.toolId === 'layer:shape');
    const flow = thenEdit(
      {
        make: (now) => {
          const made = setThreeD(now, shape.id, { kind: 'plane' });
          return made && { ...made, result: shape.id };
        },
        assets: ['kept'],
      },
      (now, id) => setThreeD(now, id, { kind: 'extrude', Depth: 33 }),
    );
    if ('problem' in flow) throw new Error('a problem');
    const made = flow.make(photo, []);
    expect(made?.result).toBe(shape.id);
    expect(flow.assets).toEqual(['kept']);
    expect(
      after(photo, made).steps.find((s) => s.id === shape.id)?.values,
    ).toMatchObject({ threeD: 'extrude', threeDDepth: 33 });
    const problem = { problem: 'nothing' } as const;
    expect(thenEdit<string>(problem, () => null)).toBe(problem);
  });
});

describe('Expand Appearance of 3D', () => {
  const frame = { width: 400, height: 300 };
  const made = (values: Record<string, unknown>) => {
    const photo = add(EMPTY, 'layer:shape', {
      values: { fill: '#ff0000', ...values },
    });
    const shape = photo.steps.find((step) => step.toolId === 'layer:shape');
    if (!shape) throw new Error('no shape');
    return { photo, shape };
  };

  it('makes each face a path in its lit color, back to front, one undo', () => {
    const { photo, shape } = made({
      threeD: 'extrude',
      threeDDepth: 20,
      strokeWidth: 0,
    });
    const edit = expandAppearance(photo, shape.id, frame);
    expect(edit?.label).toBe('Expand appearance');
    const done = after(photo, edit);
    const paths = done.steps.filter((step) => step.toolId === 'layer:path');
    expect(paths.length).toBe(edit?.result.length);
    // A box's front and back and its four sides, those that show.
    expect(paths.length).toBeGreaterThan(2);
    expect(done.steps.some((step) => step.id === shape.id)).toBe(false);
    for (const path of paths) {
      expect(path.values.threeD).toBe('none');
      expect(path.values.fill).toMatch(/^#[0-9a-f]{6}$/);
      expect(path.values.stroke).toBe(path.values.fill);
      expect(path.groupId).toBe(shape.groupId);
    }
    // Lit faces differ: the light falls on them at different angles.
    expect(new Set(paths.map((path) => path.values.fill)).size).toBeGreaterThan(
      1,
    );
    expect(done.selection).toEqual({
      kind: 'step',
      stepId: paths[paths.length - 1].id,
    });
  });

  it('expands an inflated shape, on both sides too', () => {
    for (const both of [false, true]) {
      const { photo, shape } = made({
        threeD: 'inflate',
        threeDBothSides: both,
      });
      const edit = expandAppearance(photo, shape.id, frame);
      expect(edit?.result.length).toBeGreaterThan(both ? 600 : 300);
    }
  });

  it('expands a plane into one face', () => {
    const { photo, shape } = made({ threeD: 'plane' });
    expect(expandAppearance(photo, shape.id, frame)?.result).toHaveLength(1);
  });

  it('expands a revolved box (a cylinder), and a sphere of every face it has', () => {
    const box = made({ threeD: 'revolve' });
    const edit = expandAppearance(box.photo, box.shape.id, frame);
    expect(edit?.result.length).toBeGreaterThan(48);
    // Illustrator expands any 3D object; there is no face count past which it stays 3D.
    const sphere = made({ shape: 'ellipse', threeD: 'revolve' });
    const faces = expandAppearance(sphere.photo, sphere.shape.id, frame);
    expect(faces?.result.length).toBeGreaterThan(1200);
  }, 60_000);

  it('keeps Map Art as paths over the faces, clipped to the front', () => {
    const withArt = add(EMPTY, 'layer:shape', {
      values: { shape: 'ellipse', fill: '#0000ff', strokeWidth: 0 },
    });
    const art = withArt.steps.find((step) => step.toolId === 'layer:shape');
    if (!art) throw new Error('no art');
    const photo = add(withArt, 'layer:shape', {
      values: {
        fill: '#ff0000',
        strokeWidth: 0,
        threeD: 'extrude',
        threeDDepth: 20,
        threeDArt: art.id,
      },
    });
    const shape = photo.steps.find(
      (step) => step.toolId === 'layer:shape' && step.id !== art.id,
    );
    if (!shape) throw new Error('no shape');
    const edit = expandAppearance(photo, shape.id, frame);
    const done = after(photo, edit);
    const made = done.steps.filter((step) => edit?.result.includes(step.id));
    const mapped = made.filter((step) => step.values.mask === 'path');
    expect(mapped.length).toBeGreaterThan(0);
    // Over the faces, in the artwork's paint, no longer 3D.
    expect(made.at(-1)?.values.mask).toBe('path');
    for (const piece of mapped) {
      // Its blue, lit as the front it lies on.
      expect(piece.values.fill).toMatch(/^#0.0.[89a-f].$/);
      expect(piece.values.threeD).toBe('none');
      const mask = piece.values.maskPath as { points: { x: number }[] }[];
      for (const point of mask.flatMap((subpath) => subpath.points)) {
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(1);
      }
    }
    // The artwork itself stays as it was.
    expect(done.steps.find((step) => step.id === art.id)).toEqual(art);
  });

  it('keeps a 3D object whose Map Art is a picture as it is', () => {
    const withArt = add(EMPTY, 'layer:text');
    const art = withArt.steps.find((step) => step.toolId === 'layer:text');
    const photo = add(withArt, 'layer:shape', {
      values: { fill: '#ff0000', threeD: 'extrude', threeDArt: art?.id },
    });
    const shape = photo.steps.find((step) => step.toolId === 'layer:shape');
    expect(expandAppearance(photo, String(shape?.id), frame)).toBeNull();
  });
});
