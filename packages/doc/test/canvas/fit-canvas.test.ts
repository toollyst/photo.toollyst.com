import { describe, expect, it } from 'vitest';

import {
  addArtboard,
  artboardsOf,
  canvasSize,
  fitArtboard,
  revealAll,
  setArtboards,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const PHOTO = { width: 1000, height: 500 };

/** A shape reaching 100 px past the left and 100 px past the bottom. */
function overhanging() {
  return layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      placement: { x: -0.1, y: 0.6, width: 0.4, height: 0.6, rotation: 0 },
    },
  });
}

describe('revealAll', () => {
  it('grows the canvas by as much as a layer reaches past it, the layer in place', () => {
    const { photo, id } = overhanging();
    const edit = revealAll(photo, PHOTO);
    expect(edit?.result).toEqual({ width: 1100, height: 600 });
    const done = after(photo, edit);
    expect(canvasSize(done, PHOTO)).toEqual({ width: 1100, height: 600 });
    // The shape now starts at the canvas's left edge and ends at its bottom.
    const box = done.steps.find((step) => step.id === id)?.values.placement as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    expect(box.x * 1100).toBeCloseTo(0, 2);
    expect((box.y + box.height) * 600).toBeCloseTo(600, 2);
    expect(box.width * 1100).toBeCloseTo(400, 2);
    // All of it shows now: nothing more to reveal.
    expect(revealAll(done, { width: 1100, height: 600 })).toBeNull();
  });

  it('says what every layer needed when that is past a canvas’s largest', () => {
    // A 12,000 px picture with a shape reaching 12,000 px past its right.
    const wide = { width: 12000, height: 6000 };
    const { photo } = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        placement: { x: 0.5, y: 0.1, width: 1.5, height: 0.5, rotation: 0 },
      },
    });
    const edit = revealAll(photo, wide);
    expect(edit?.result).toEqual({
      width: 16384,
      height: 6000,
      asked: { width: 24000, height: 6000 },
    });
  });

  it('does nothing when everything is on the canvas', () => {
    const { photo } = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        placement: { x: 0.1, y: 0.1, width: 0.5, height: 0.5, rotation: 0 },
      },
    });
    expect(revealAll(photo, PHOTO)).toBeNull();
    expect(revealAll(EMPTY, PHOTO)).toBeNull();
  });
});

describe('fitArtboard', () => {
  it('fits a page round the art on it, kept on the canvas', () => {
    const { photo: shaped } = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        placement: { x: 0.1, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
      },
    });
    const { photo, id } = layered(shaped, 'layer:shape', {
      values: {
        shape: 'rect',
        placement: { x: 0.6, y: 0.1, width: 0.2, height: 0.2, rotation: 0 },
      },
    });
    const paged = after(
      photo,
      setArtboards(photo, [
        { name: 'Left', x: 0, y: 0, width: 500, height: 500 },
        { name: 'Right', x: 500, y: 0, width: 500, height: 500 },
      ]),
    );
    const left = after(paged, fitArtboard(paged, PHOTO, 'Left'));
    expect(artboardsOf(left)?.boards[0]).toEqual({
      name: 'Left',
      x: 100,
      y: 100,
      width: 200,
      height: 200,
    });
    // Fit to Selected Art: round the shape given.
    const right = after(paged, fitArtboard(paged, PHOTO, 1, [id]));
    expect(artboardsOf(right)?.boards[1]).toMatchObject({
      x: 600,
      y: 50,
      width: 200,
      height: 100,
    });
    expect(fitArtboard(left, PHOTO, 'Left')).toBeNull();
    expect(fitArtboard(paged, PHOTO, 'Nowhere')).toBeNull();
  });

  it('measures on the canvas the document says, not the picture last drawn', () => {
    // A 300 px canvas, a square on its right two thirds; a page added
    // beside it doubles the canvas. Fit at once, before the picture of the
    // wider canvas is drawn: the frame given is the 300 px one.
    const drawn = { width: 300, height: 100 };
    const { photo, id } = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        placement: { x: 1 / 3, y: 0, width: 2 / 3, height: 1, rotation: 0 },
      },
    });
    const paged = after(photo, addArtboard(photo, drawn, { gap: 0 }));
    expect(canvasSize(paged, drawn)).toEqual({ width: 600, height: 100 });
    const fitted = after(paged, fitArtboard(paged, drawn, 0, [id]));
    expect(artboardsOf(fitted)?.boards[0]).toMatchObject({
      x: 100,
      width: 200,
    });
    // Reveal All reads the same canvas: nothing past it.
    expect(revealAll(paged, drawn)).toBeNull();
  });
});
