import { describe, expect, it } from 'vitest';

import { removeView, renameView, saveView, viewsOf } from '../../src';
import { mapLayout } from '../../src/canvas/layout-moved';
import { after, EMPTY } from '../fixtures';

const VIEW = { zoom: 2, x: 300, y: 120, turn: 30 };

describe('views kept by name', () => {
  it('are named, renamed and taken away, each an undo of its own', () => {
    const one = after(EMPTY, saveView(EMPTY, VIEW));
    const two = after(one, saveView(one, { ...VIEW, name: ' Eye ' }));
    expect(viewsOf(two).map(({ name }) => name)).toEqual(['View 1', 'Eye']);
    const [first, eye] = viewsOf(two);
    expect(renameView(two, eye.id, '  ')).toBeNull();
    const named = after(two, renameView(two, eye.id, 'Left eye'));
    expect(viewsOf(named)[1]).toEqual({ ...eye, name: 'Left eye' });
    const less = after(named, removeView(named, first.id));
    expect(viewsOf(less).map(({ name }) => name)).toEqual(['Left eye']);
    const none = after(less, removeView(less, eye.id));
    expect(none.layout?.views).toBeUndefined();
    expect(removeView(none, eye.id)).toBeNull();
  });

  it('look at the same part after the photo is cropped and made twice as large', () => {
    const photo = after(EMPTY, saveView(EMPTY, VIEW));
    const moved = mapLayout(photo.layout ?? {}, [2, 0, 0, 2, -200, -40], {
      width: 800,
      height: 600,
    });
    expect(moved.views?.[0]).toMatchObject({ x: 400, y: 200, zoom: 1 });
  });
});
