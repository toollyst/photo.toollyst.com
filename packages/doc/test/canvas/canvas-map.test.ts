import { applyHomography } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  CROP_TOOL,
  canvasMap,
  insertStep,
  layerCanvas,
  PERSPECTIVE_CROP_TOOL,
  type PhotoDocument,
  seenPoint,
  TURN_TOOL,
  turnOf,
} from '../../src';
import { EMPTY } from '../fixtures';

const SIZE = { width: 1200, height: 800 };

/** A photo with canvas steps, lowest first. */
function photoWith(
  ...canvas: [toolId: string, values: Record<string, unknown>][]
): PhotoDocument {
  let steps: PhotoDocument['steps'] = [];
  for (const [toolId, values] of canvas) {
    const added = insertStep(
      { ...EMPTY, selection: { kind: 'output' } },
      { toolId, index: 0, values: values as never, others: [] },
    );
    steps = [...steps, ...(added?.steps ?? [])];
  }
  return { ...EMPTY, steps };
}

const placed = (photo: PhotoDocument, x: number, y: number) => {
  const made = canvasMap(photo, photo.steps, SIZE);
  return (
    made &&
    applyHomography(made.map, x, y).map((n) => Math.round(n * 1e6) / 1e6)
  );
};

describe('where the canvas steps put the photo', () => {
  it('is as large as the canvas is', () => {
    for (const photo of [
      photoWith([TURN_TOOL, { rotate: 90, angle: 7 }]),
      photoWith(
        [TURN_TOOL, { angle: -12, edges: 'expand' }],
        [
          CROP_TOOL,
          { area: { x: 0.2, y: 0.1, width: 0.5, height: 0.6 }, aspect: '1:1' },
        ],
        ['layer:upscale', { factor: 2 }],
      ),
      photoWith([
        PERSPECTIVE_CROP_TOOL,
        { top: { x1: 0.2, y1: 0.1, x2: 0.8, y2: 0.2 }, aspect: '3:2' },
      ]),
    ]) {
      expect(canvasMap(photo, photo.steps, SIZE)?.size).toEqual(
        layerCanvas(photo, SIZE),
      );
    }
  });

  it('goes the way a turn and a mirror are seen', () => {
    for (const rotate of [0, 90, 180, 270]) {
      for (const [flipH, flipV] of [
        [false, false],
        [true, false],
        [false, true],
      ]) {
        const photo = photoWith([TURN_TOOL, { rotate, flipH, flipV }]);
        const at = seenPoint(turnOf(photo), { x: 0.25, y: 0.1 });
        const size = layerCanvas(photo, SIZE) ?? SIZE;
        expect(placed(photo, 300, 80)).toEqual([
          Math.round(at.x * size.width),
          Math.round(at.y * size.height),
        ]);
      }
    }
  });

  it('cuts, sizes and straightens', () => {
    const crop = { area: { x: 0.25, y: 0.5, width: 0.5, height: 0.5 } };
    expect(placed(photoWith([CROP_TOOL, crop]), 400, 500)).toEqual([100, 100]);
    expect(
      placed(
        photoWith([CROP_TOOL, crop], ['layer:upscale', { factor: 2 }]),
        400,
        500,
      ),
    ).toEqual([200, 200]);
    // A tilt turns the photo round its middle, which stays the middle.
    const tilted = photoWith([TURN_TOOL, { angle: 10 }]);
    const size = layerCanvas(tilted, SIZE);
    expect(placed(tilted, 600, 400)).toEqual([
      (size?.width ?? 0) / 2,
      (size?.height ?? 0) / 2,
    ]);
    // Its corners go to the corners of what comes out.
    const corners = photoWith([
      PERSPECTIVE_CROP_TOOL,
      {
        top: { x1: 0.2, y1: 0.1, x2: 0.8, y2: 0.2 },
        bottom: { x1: 0.1, y1: 0.9, x2: 0.95, y2: 0.8 },
      },
    ]);
    const out = layerCanvas(corners, SIZE);
    expect(placed(corners, 240, 80)).toEqual([0, 0]);
    expect(placed(corners, 1140, 640)).toEqual([out?.width, out?.height]);
  });

  it('is not known of what only drawing tells', () => {
    expect(placed(photoWith(['layer:trim', {}]), 0, 0)).toBeNull();
    const hidden = photoWith(['layer:trim', {}]);
    hidden.steps = hidden.steps.map((step) => ({ ...step, enabled: false }));
    expect(placed(hidden, 5, 6)).toEqual([5, 6]);
  });
});
