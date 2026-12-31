import { describe, expect, test } from 'vitest';

import { BITMAP_TOOL, BOARD_TOOL, placePicture } from '../../src';
import { after, EMPTY } from '../fixtures';

const FRAME = { width: 1000, height: 1000 };

describe('a picture put on the photo', () => {
  test('goes on a layer of its own, as Pixels, selected', () => {
    const edit = placePicture(
      EMPTY,
      {
        assetId: 'logo',
        picture: { width: 400, height: 200 },
        frame: FRAME,
        name: 'logo.png',
      },
      [],
    );
    const photo = after(EMPTY, edit);
    const [board, pixels] = photo.steps;
    expect(board.toolId).toBe(BOARD_TOOL);
    expect(pixels.toolId).toBe(BITMAP_TOOL);
    expect(pixels.values.asset).toBe('logo');
    expect(pixels.groupId).toBe(board.groupId);
    expect(photo.groups[board.groupId ?? '']?.name).toBe('logo.png');
    expect(edit?.result).toBe(pixels.id);
    expect(photo.selection).toEqual({ kind: 'step', stepId: pixels.id });
  });

  test('keeps a small picture at its own size, in the middle', () => {
    const photo = after(
      EMPTY,
      placePicture(
        EMPTY,
        {
          assetId: 'logo',
          picture: { width: 400, height: 200 },
          frame: FRAME,
          name: 'Logo',
        },
        [],
      ),
    );
    expect(photo.steps[1].values.placement).toEqual({
      x: 0.3,
      y: 0.4,
      width: 0.4,
      height: 0.2,
      rotation: 0,
    });
  });

  test('scales a large one down to fit, keeping its shape', () => {
    const photo = after(
      EMPTY,
      placePicture(
        EMPTY,
        {
          assetId: 'big',
          picture: { width: 4000, height: 2000 },
          frame: { width: 1000, height: 500 },
          name: 'Big',
        },
        [],
      ),
    );
    const box = photo.steps[1].values.placement as {
      width: number;
      height: number;
      x: number;
      y: number;
    };
    // 60% of the frame at most, on the side that runs out first.
    expect(box.width).toBeCloseTo(0.6);
    expect(box.height).toBeCloseTo(0.6);
    expect(box.x).toBeCloseTo(0.2);
    expect(box.y).toBeCloseTo(0.2);
    // Its shape on the frame: 0.6 × 1000 by 0.6 × 500 is 2:1.
    expect((box.width * 1000) / (box.height * 500)).toBeCloseTo(2);
  });

  test('has nothing to do without a picture', () => {
    expect(
      placePicture(
        EMPTY,
        {
          assetId: 'none',
          picture: { width: 0, height: 0 },
          frame: FRAME,
          name: 'Empty',
        },
        [],
      ),
    ).toBeNull();
  });
});
