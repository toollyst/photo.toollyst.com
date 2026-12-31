import { describe, expect, it } from 'vitest';

import { type PhotoDocument, SAME_BY, sameAs, toggleLock } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const box = (x: number, width = 0.2) => ({
  x,
  y: 0.1,
  width,
  height: 0.2,
  rotation: 0,
});

/** Things alike and not: two red stars (one big), a red square, a blue star with a stroke, two texts. */
function page() {
  let photo: PhotoDocument = EMPTY;
  const add = (toolId: string, values: Record<string, unknown>) => {
    const made = layered(photo, toolId, { values });
    photo = made.photo;
    return made.id;
  };
  const star = add('layer:shape', {
    shape: 'star',
    fill: '#ff0000',
    placement: box(0),
  });
  const big = add('layer:shape', {
    shape: 'star',
    fill: '#ff0000',
    placement: box(0.3, 0.4),
    opacity: 50,
  });
  const square = add('layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.6),
  });
  const blue = add('layer:shape', {
    shape: 'star',
    fill: '#0000ff',
    stroke: '#000000',
    strokeWidth: 2,
    placement: box(0.8),
  });
  const title = add('layer:text', { text: 'A', font: 'serif', size: 10 });
  const note = add('layer:text', {
    text: 'B',
    font: 'serif',
    size: 5,
    color: '#ff0000',
  });
  return { photo, star, big, square, blue, title, note };
}

describe('Select › Same', () => {
  it('finds the things alike in each way, the one asked about among them', () => {
    const { photo, star, big, square, blue, title, note } = page();
    expect(sameAs(photo, star, 'fill')).toEqual([star, big, square, note]);
    expect(sameAs(photo, star, 'kind')).toEqual([star, big, square, blue]);
    // Global Edit: the same shape at any size, not the square.
    expect(sameAs(photo, star, 'shape')).toEqual([star, big, blue]);
    expect(sameAs(photo, big, 'opacity')).toEqual([big]);
    expect(sameAs(photo, blue, 'stroke')).toEqual([blue]);
    expect(sameAs(photo, title, 'font')).toEqual([title, note]);
    expect(sameAs(photo, title, 'font-size')).toEqual([title]);
  });

  it('finds nothing where the thing has nothing to be alike in', () => {
    const { photo, star } = page();
    expect(sameAs(photo, star, 'stroke')).toEqual([]);
    expect(sameAs(photo, star, 'font')).toEqual([]);
    expect(sameAs(photo, 'gone', 'fill')).toEqual([]);
  });

  it('leaves out what is hidden or locked', () => {
    const { photo, star, big, square } = page();
    const locked = after(photo, toggleLock(photo, { stepId: big }));
    expect(sameAs(locked, star, 'fill')).not.toContain(big);
    expect(sameAs(locked, star, 'fill')).toContain(square);
  });

  it('answers every way it names', () => {
    const { photo, star } = page();
    for (const by of SAME_BY) {
      expect(Array.isArray(sameAs(photo, star, by))).toBe(true);
    }
  });
});
