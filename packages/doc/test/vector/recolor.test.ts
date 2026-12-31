import { describe, expect, it } from 'vitest';

import { colorsUsed, recolor, recolorFrom, recolorSteps } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

describe('recolor', () => {
  it('maps a color to another, within a tolerance', () => {
    const map = [{ from: '#ff0000', to: '#00FF00' }];
    expect(recolor('#ff0000', { map })).toBe('#00ff00');
    expect(recolor('#f80808', { map })).toBe('#f80808');
    expect(recolor('#f80808', { map, tolerance: 20 })).toBe('#00ff00');
  });

  it('turns hues and shifts saturation and lightness', () => {
    expect(recolor('#ff0000', { hue: 120 })).toBe('#00ff00');
    expect(recolor('#ff0000', { saturation: -100 })).toBe('#808080');
    expect(recolor('#808080', { lightness: 100 })).toBe('#ffffff');
    expect(recolor('#808080', { lightness: -100 })).toBe('#000000');
    expect(recolor('transparent', { hue: 90 })).toBe('transparent');
  });
});

describe('recolorSteps', () => {
  it('changes the colors of the layers named, gradients too, never their words', () => {
    const shape = layered(EMPTY, 'layer:shape', {
      values: {
        fill: '#ff0000',
        fillStyle: 'gradient',
        fillEnd: '#0000ff',
        fillStops: [{ at: 50, color: '#ff0000' }],
      },
    });
    const text = layered(shape.photo, 'layer:text', {
      values: { text: '#ff0000', color: '#ff0000' },
    });
    const map = [{ from: '#ff0000', to: '#00ff00' }];
    const only = recolorSteps(text.photo, [shape.id], { map });
    expect(only?.result).toEqual([shape.id]);
    const done = after(text.photo, only);
    expect(done.steps.find((s) => s.id === shape.id)?.values).toMatchObject({
      fill: '#00ff00',
      fillEnd: '#0000ff',
      fillStops: [{ at: 50, color: '#00ff00' }],
    });
    const all = after(text.photo, recolorSteps(text.photo, [], { map }));
    expect(all.steps.find((s) => s.id === text.id)?.values).toMatchObject({
      text: '#ff0000',
      color: '#00ff00',
    });
    expect(recolorSteps(all, [], { map })).toBeNull();
  });

  it('leaves colors a layer doesn’t use now, a style turned off', () => {
    const board = layered(EMPTY, 'layer:board');
    const styled = (overlay: boolean) => ({
      ...board.photo,
      steps: board.photo.steps.map((step) => ({
        ...step,
        values: {
          ...step.values,
          styleOverlay: overlay,
          styleOverlayColor: '#ff0000',
        },
      })),
    });
    const map = [{ from: '#ff0000', to: '#00ff00' }];
    expect(recolorSteps(styled(false), [], { map })).toBeNull();
    expect(recolorSteps(styled(true), [], { map })?.result).toEqual([board.id]);
  });

  it('recolors the colors of a text’s styled ranges', () => {
    const { photo, id } = layered(EMPTY, 'layer:text', {
      values: {
        text: 'Red word',
        color: '#ffffff',
        runs: [{ start: 0, end: 3, color: '#ff0000', underline: true }],
      },
    });
    const done = after(
      photo,
      recolorSteps(photo, [id], { map: [{ from: '#ff0000', to: '#00ff00' }] }),
    );
    expect(done.steps.find((step) => step.id === id)?.values.runs).toEqual([
      { start: 0, end: 3, color: '#00ff00', underline: true },
    ]);
  });

  it('recolors a Live Paint’s faces and edges', () => {
    const live = layered(EMPTY, 'layer:live-paint', {
      values: {
        fills: [{ x: 0.5, y: 0.5, color: '#ff0000' }],
        edges: [{ x: 0, y: 0.5, color: '#ff0000', width: 1 }],
      },
    });
    const done = after(
      live.photo,
      recolorSteps(live.photo, [live.id], {
        map: [{ from: '#ff0000', to: '#00ff00' }],
      }),
    );
    expect(done.steps.find((s) => s.id === live.id)?.values).toMatchObject({
      fills: [{ x: 0.5, y: 0.5, color: '#00ff00' }],
      edges: [{ x: 0, y: 0.5, color: '#00ff00', width: 1 }],
    });
  });
});

describe('recolorFrom', () => {
  const two = () => {
    const under = layered(EMPTY, 'layer:shape', {
      values: { fill: '#ff0000', stroke: '#123456', strokeWidth: 0 },
    });
    const over = layered(under.photo, 'layer:shape', {
      values: { fill: '#0000ff', stroke: '#ff0000', strokeWidth: 2 },
    });
    return { photo: over.photo, under: under.id, over: over.id };
  };

  it('lists the colors shown, the top layer’s first, once each', () => {
    const { photo, under } = two();
    expect(colorsUsed(photo)).toEqual(['#0000ff', '#ff0000']);
    expect(colorsUsed(photo, [under])).toEqual(['#ff0000']);
  });

  it('starts from the first colors at every try, so two that met part again', () => {
    const { photo, under, over } = two();
    const start = photo.steps;
    const met = after(
      photo,
      recolorFrom(photo, start, [], {
        map: [{ from: '#ff0000', to: '#0000ff' }],
      }),
    );
    expect(colorsUsed(met)).toEqual(['#0000ff']);
    const tried = recolorFrom(met, start, [], {
      map: [{ from: '#ff0000', to: '#00aa00' }],
    });
    expect(tried).toMatchObject({ key: 'recolor', live: true });
    const parted = after(met, tried);
    const fill = (id: string) =>
      parted.steps.find((step) => step.id === id)?.values.fill;
    expect([fill(under), fill(over)]).toEqual(['#00aa00', '#0000ff']);
    // Back where it began, and nothing to do there.
    const back = after(parted, recolorFrom(parted, start, [], {}));
    expect(back.steps).toEqual(start);
    expect(recolorFrom(back, start, [], {})).toBeNull();
  });
});
