import type { FormValues, Rect } from '@photo/engine';
import { applyAffine } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  CROP_TOOL,
  cropGround,
  cropOf,
  cropShown,
  type Edit,
  isFramed,
  type PhotoDocument,
  pictureOn,
  type Step,
  sameDrawn,
  setCrop,
  settleOn,
  startCropOver,
  straightenTo,
  TURN_TOOL,
  turnEdges,
  turnOf,
  turnPhoto,
  wholeOf,
} from '../../src';
import { EMPTY, tools } from '../fixtures';

const PHOTO = { width: 1200, height: 800 };
const HALF: Rect = { x: 0.5, y: 0, width: 0.5, height: 1 };

const made = (photo: PhotoDocument, edit: Edit<unknown> | null) => {
  if (!edit) throw new Error('nothing to do');
  return settleOn(photo, edit, PHOTO);
};
const on = (
  ...steps: { toolId: string; values: FormValues; enabled?: boolean }[]
): PhotoDocument => ({
  ...EMPTY,
  selection: { kind: 'source' },
  steps: steps.map(
    (step, k): Step => ({ id: `${step.toolId} ${k}`, enabled: true, ...step }),
  ),
});

describe('cropping by a frame', () => {
  it('is in the document from the first change of it, what is selected kept', () => {
    const photo = on();
    expect(setCrop(photo, {})).toBeNull();
    expect(setCrop(photo, cropOf(photo))).toBeNull();
    const once = made(photo, setCrop(photo, { area: HALF }));
    expect(tools(once)).toEqual([CROP_TOOL]);
    expect(cropOf(once)).toEqual({ area: HALF, aspect: 'free' });
    expect(once.selection).toEqual({ kind: 'source' });
    const square = made(once, setCrop(once, { aspect: '1:1' }));
    expect(cropOf(square)).toEqual({ area: HALF, aspect: '1:1' });
    expect(cropShown(cropOf(square), PHOTO)).toEqual({
      x: 0.5,
      y: 0.125,
      width: 0.5,
      height: 0.75,
    });
    for (const edit of [
      setCrop(photo, { area: HALF }),
      setCrop(once, { aspect: '1:1' }),
    ]) {
      expect(edit).not.toHaveProperty('live');
      expect(edit).not.toHaveProperty('key');
    }
  });

  it('is the last crop of a photo cropped twice, and one hidden is shown again', () => {
    const twice = on(
      { toolId: CROP_TOOL, values: { area: HALF } },
      { toolId: CROP_TOOL, values: { area: HALF, aspect: '4:5' } },
    );
    expect(cropOf(twice).aspect).toBe('4:5');
    const hidden = on({
      toolId: CROP_TOOL,
      values: { area: HALF },
      enabled: false,
    });
    expect(isFramed(hidden)).toBe(false);
    const shown = made(hidden, setCrop(hidden, { area: HALF }));
    expect(tools(shown)).toEqual([CROP_TOOL]);
    expect(cropOf(shown).area).toEqual(HALF);
  });
});

describe('straightening', () => {
  it('sets the angle, and what fills the corners, one edit each', () => {
    const photo = on({ toolId: TURN_TOOL, values: { rotate: 90 } });
    expect(straightenTo(photo, { angle: 0 })).toBeNull();
    const leaned = made(photo, straightenTo(photo, { angle: 3.5 }));
    expect(turnOf(leaned)).toMatchObject({ rotate: 90, angle: 3.5 });
    expect(turnEdges(leaned)).toBe('crop');
    const filled = made(leaned, straightenTo(leaned, { edges: 'fill' }));
    expect(turnOf(filled).angle).toBe(3.5);
    expect(turnEdges(filled)).toBe('fill');
  });
});

describe('starting over', () => {
  it('takes the crop, the turn, the mirror and the level back at once, what is on the photo on its pixels', () => {
    const text = {
      toolId: 'layer:shape',
      values: {
        placement: { x: 0.6, y: 0.2, width: 0.1, height: 0.1, rotation: 0 },
      },
    };
    const photo = on(text);
    expect(startCropOver(photo)).toBeNull();
    let framed = made(photo, setCrop(photo, { area: HALF }));
    framed = made(framed, turnPhoto(framed, 'right'));
    framed = made(framed, straightenTo(framed, { angle: 4 }));
    framed = made(framed, turnPhoto(framed, 'flip-horizontal'));
    expect(isFramed(framed)).toBe(true);
    const over = made(framed, startCropOver(framed));
    expect(tools(over)).toEqual(['layer:shape']);
    expect(isFramed(over)).toBe(false);
    const { placement } = over.steps[0].values as {
      placement: Record<string, number>;
    };
    for (const [key, value] of Object.entries(text.values.placement)) {
      expect(placement[key]).toBeCloseTo(value, 6);
    }
  });
});

describe('where one picture of the photo is on another', () => {
  it('is told by the documents, cropped, turned or leveled in between', () => {
    const photo = on();
    const cropped = made(photo, setCrop(photo, { area: HALF }));
    const at = pictureOn(cropped, photo, PHOTO);
    expect(at).toEqual({
      map: [1, 0, 0, 1, 600, 0],
      from: { width: 600, height: 800 },
      to: PHOTO,
    });
    expect(pictureOn(photo, photo, PHOTO)).toEqual({
      map: [1, 0, 0, 1, 0, 0],
      from: PHOTO,
      to: PHOTO,
    });
    const turned = made(photo, turnPhoto(photo, 'right'));
    const lying = pictureOn(photo, turned, PHOTO);
    expect(lying?.to).toEqual({ width: 800, height: 1200 });
    // The top left goes to the top right.
    expect(applyAffine(lying?.map ?? [1, 0, 0, 1, 0, 0], 0, 0)).toEqual([
      800, 0,
    ]);
    const trimmed = on({ toolId: 'layer:trim', values: {} });
    expect(pictureOn(trimmed, photo, PHOTO)).toBeNull();
  });
});

describe('what the frame is put on', () => {
  it('is the photo as it is until it is cropped, then all of it', () => {
    const photo = on({ toolId: 'layer:resize', values: { width: 600 } });
    expect(cropGround(photo, PHOTO)).toMatchObject({
      plain: true,
      size: PHOTO,
      frame: { area: { x: 0, y: 0, width: 1, height: 1 }, aspect: 'free' },
    });
    const cropped = made(photo, setCrop(photo, { area: HALF }));
    expect(cropGround(cropped, PHOTO)).toMatchObject({
      plain: false,
      size: PHOTO,
      frame: { area: HALF },
    });
    const trimmed = on({ toolId: 'layer:trim', values: {} });
    expect(cropGround(trimmed, PHOTO)).toMatchObject({
      plain: false,
      size: PHOTO,
    });
  });

  it('leans with the ruler before the photo does, the frame with it', () => {
    const photo = on({ toolId: CROP_TOOL, values: { area: HALF } });
    const ground = cropGround(photo, PHOTO, 10);
    const leaned = made(photo, straightenTo(photo, { angle: 10 }));
    expect(ground.size).toEqual(cropGround(leaned, PHOTO).size);
    expect(ground.frame).toEqual(cropOf(leaned));
    expect(cropOf(photo).area).toEqual(HALF);
    // Pictures of the photo as it is lie on it turned.
    const whole = wholeOf(photo, CROP_TOOL, PHOTO);
    expect(whole).not.toBeNull();
    const at = whole && pictureOn(whole.of, ground.on, PHOTO);
    expect(at?.map[0]).toBeCloseTo(Math.cos((10 * Math.PI) / 180), 9);
    expect(at?.to).toEqual(ground.size);
  });

  it('is drawn once for the photo, however its frame and angle go', () => {
    const look = {
      toolId: 'layer:shape',
      values: {
        placement: { x: 0.6, y: 0.2, width: 0.1, height: 0.1, rotation: 0 },
      },
    };
    let photo = on({ toolId: CROP_TOOL, values: { area: HALF } }, look);
    const first = wholeOf(photo, CROP_TOOL, PHOTO);
    photo = made(photo, setCrop(photo, { aspect: '1:1' }));
    photo = made(photo, straightenTo(photo, { angle: 7 }));
    const same = wholeOf(photo, CROP_TOOL, PHOTO);
    expect(first && same && sameDrawn(first.of, same.of)).toBe(true);
    photo = made(photo, turnPhoto(photo, 'right'));
    const turned = wholeOf(photo, CROP_TOOL, PHOTO);
    expect(first && turned && sameDrawn(first.of, turned.of)).toBe(false);
  });
});
