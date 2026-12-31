import { decodeTip, type Tip } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  brushPreset,
  brushTipRender,
  defineBrushFlow,
  isFlowProblem,
  type PhotoDocument,
  readLibrary,
  removeBrush,
  saveBrush,
  saveToLibrary,
  selectArea,
  takeFromLibrary,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** A black dot on its layer, hidden, over a red box. */
function drawn() {
  const box = layered(EMPTY, 'layer:shape', { values: { fill: '#ff0000' } });
  const dot = layered(box.photo, 'layer:shape', {
    values: { shape: 'ellipse', fill: '#000000' },
  });
  const photo: PhotoDocument = {
    ...dot.photo,
    steps: dot.photo.steps.map((step) =>
      step.id === dot.id ? { ...step, enabled: false } : step,
    ),
  };
  return { photo, box: box.id, dot: dot.id };
}

/** A picture as the window draws one: a black disc on white, 40 × 20. */
const disc = async () => {
  const data = new Uint8ClampedArray(40 * 20 * 4).fill(255);
  for (let y = 0; y < 20; y++) {
    for (let x = 0; x < 40; x++) {
      if (Math.hypot(x - 20, y - 10) < 6)
        data.set([0, 0, 0, 255], (y * 40 + x) * 4);
    }
  }
  return { width: 40, height: 20, data };
};

/** A photo as large as `disc` is, and where a large tip would go. */
const FRAME = { width: 40, height: 20 };
const keepTip = async () => 'kept';

describe('brush presets', () => {
  it('are kept by name, changed by id, found by either, and deleted', () => {
    const made = saveBrush(EMPTY, {
      name: 'Grass',
      brush: { spacing: 40, sizeJitter: 300, flipXJitter: true },
    });
    const photo = after(EMPTY, made);
    const id = made?.result as string;
    expect(made?.label).toBe('Define brush');
    // Kept within range.
    expect(brushPreset(photo, 'Grass')).toEqual({
      id,
      name: 'Grass',
      style: { spacing: 40, sizeJitter: 100, flipXJitter: true },
    });
    const changed = after(
      photo,
      saveBrush(photo, { id, brush: { spacing: 10 } }),
    );
    expect(brushPreset(changed, id)).toMatchObject({
      name: 'Grass',
      style: { spacing: 10 },
    });
    expect(saveBrush(photo, { id: 'nope', brush: {} })).toBeNull();
    expect(
      brushPreset(after(changed, removeBrush(changed, id)), id),
    ).toBeNull();
    expect(removeBrush(changed, 'nope')).toBeNull();
    // Read back as kept, a bad tip dropped.
    expect(
      readLibrary({
        brushes: [{ id: 'b', name: 'B', style: { tip: 'x', hardness: 50 } }],
      }),
    ).toEqual({ brushes: [{ id: 'b', name: 'B', style: { hardness: 50 } }] });
  });

  it('draw a layer alone on white, shown though hidden', () => {
    const { photo, box, dot } = drawn();
    const render = brushTipRender(photo, dot);
    const on = render?.steps.filter((step) => step.enabled !== false);
    expect(on?.map((step) => step.id)).toEqual(
      expect.arrayContaining(['brush:white', dot]),
    );
    expect(on?.map((step) => step.id)).not.toContain(box);
    const white = render?.steps.findIndex((step) => step.id === 'brush:white');
    const at = render?.steps.findIndex((step) => step.id === dot);
    expect(white).toBeLessThan(at as number);
    expect(brushTipRender(photo, 'nope')).toBeNull();
  });

  it('draw what shows with white outside the selection', () => {
    const { photo } = drawn();
    const selected = after(
      photo,
      selectArea(
        photo,
        { kind: 'rect', rect: { x: 0, y: 0, width: 0.5, height: 0.5 } },
        'replace',
      ),
    );
    const render = brushTipRender(selected);
    const outside = render?.steps.find((step) => step.id === 'brush:outside');
    expect(outside?.values).toMatchObject({
      mask: 'area',
      maskInvert: true,
      color: '#ffffff',
    });
    expect(
      brushTipRender(photo)?.steps.some((step) => step.id === 'brush:outside'),
    ).toBe(false);
  });

  it('define a brush of a drawn layer: a sampled tip cut to what it draws', async () => {
    const { photo, dot } = drawn();
    const asked: number[] = [];
    const flow = await defineBrushFlow(
      photo,
      { from: dot, name: 'Dot' },
      {
        frame: FRAME,
        keepTip,
        pixels: async (_document, side) => {
          asked.push(side);
          return disc();
        },
      },
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(photo, []);
    const kept = brushPreset(after(photo, edit), 'Dot');
    expect(asked).toEqual([5000]);
    expect(kept?.style.spacing).toBe(25);
    const tip = decodeTip(kept?.style.tip as string);
    expect(tip?.width).toBeGreaterThanOrEqual(11);
    expect(tip?.width).toBeLessThanOrEqual(12);
    const blank = await defineBrushFlow(
      photo,
      {},
      {
        frame: FRAME,
        keepTip,
        pixels: async () => ({
          width: 2,
          height: 2,
          data: new Uint8ClampedArray(16).fill(255),
        }),
      },
    );
    expect(blank).toEqual({ problem: 'empty' });
    expect(
      await defineBrushFlow(
        photo,
        { from: 'nope' },
        { frame: FRAME, keepTip, pixels: disc },
      ),
    ).toEqual({ problem: 'nothing' });
  });

  it('a large tip is an asset of its own, every pixel as it was drawn', async () => {
    const { photo, dot } = drawn();
    // 200 × 1, each pixel darker than the one before, white round it.
    const data = new Uint8ClampedArray(202 * 3 * 4).fill(255);
    for (let x = 0; x < 200; x++) {
      const gray = 200 - x;
      data.set([gray, gray, gray, 255], (202 + x + 1) * 4);
    }
    const kept: Tip[] = [];
    const flow = await defineBrushFlow(
      photo,
      { from: dot, name: 'Ramp' },
      {
        // The photo is twice as large as pictures are drawn.
        frame: { width: 404, height: 6 },
        pixels: async () => ({ width: 202, height: 3, data }),
        keepTip: async (tip) => {
          kept.push(tip);
          return 'ramp';
        },
      },
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(kept).toHaveLength(1);
    expect([kept[0].width, kept[0].height]).toEqual([200, 1]);
    expect([...kept[0].data]).toEqual(
      Array.from({ length: 200 }, (_, x) => 55 + x),
    );
    expect(flow.assets).toEqual(['ramp']);
    const brush = brushPreset(after(photo, flow.make(photo, [])), 'Ramp');
    expect(brush?.style).toMatchObject({ tip: 'asset:ramp', madeSize: 400 });
  });

  it('go through a shared library, and taking from one keeps the photo’s fonts', () => {
    const made = saveBrush(EMPTY, { name: 'Grass', brush: { spacing: 40 } });
    const photo = after(EMPTY, made);
    const shared = saveToLibrary({}, photo.library ?? {});
    expect(shared?.library.brushes?.[0].name).toBe('Grass');
    const withFont: PhotoDocument = {
      ...EMPTY,
      library: {
        fonts: [{ id: 'f', name: 'F', family: 'F', style: 'Regular' }],
      },
    };
    const taken = after(
      withFont,
      takeFromLibrary(withFont, shared?.library ?? {}),
    );
    expect(taken.library?.brushes?.[0]).toMatchObject({ name: 'Grass' });
    expect(taken.library?.fonts).toHaveLength(1);
  });
});
