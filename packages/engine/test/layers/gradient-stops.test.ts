import { describe, expect, it } from 'vitest';
import { withStops } from '../../src/layers/paint';

/** A canvas gradient that keeps the stops it is given. */
function recorder() {
  const stops: [number, string][] = [];
  const gradient = {
    addColorStop: (at: number, color: string) => stops.push([at, color]),
  } as unknown as CanvasGradient;
  return { gradient, stops };
}

describe('a gradient on a canvas', () => {
  it('fades to clear in its neighbour’s color, not through black', () => {
    // A canvas mixes unpremultiplied: "transparent" alone is clear black,
    // and a blue fading into it goes dark on the way (a glow's grey ring).
    const { gradient, stops } = recorder();
    withStops(gradient, [
      { at: 0, color: '#7fc4ff' },
      { at: 0.3, color: '#2f7bff' },
      { at: 1, color: 'transparent' },
    ]);
    expect(stops).toEqual([
      [0, '#7fc4ff'],
      [0.3, '#2f7bff'],
      [1, 'rgba(47,123,255,0)'],
    ]);
  });

  it('turns from one color to the other at a clear stop between them', () => {
    const { gradient, stops } = recorder();
    withStops(gradient, [
      { at: 0, color: '#ff0000' },
      { at: 0.5, color: 'transparent' },
      { at: 1, color: '#0000ff' },
    ]);
    expect(stops).toEqual([
      [0, '#ff0000'],
      [0.5, 'rgba(255,0,0,0)'],
      [0.5, 'rgba(0,0,255,0)'],
      [1, '#0000ff'],
    ]);
  });

  it('keeps a color’s own alpha', () => {
    const { gradient, stops } = recorder();
    withStops(gradient, [
      { at: 0, color: '#ffffff80' },
      { at: 1, color: '#000000' },
    ]);
    expect(stops).toEqual([
      [0, 'rgba(255,255,255,0.502)'],
      [1, '#000000'],
    ]);
  });
});
