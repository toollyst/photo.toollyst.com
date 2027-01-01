import { expect, it } from 'vitest';

import {
  layerCanvas,
  perspectiveCropOf,
  photoOfScan,
  scanBox,
  scanNames,
} from '../../src';
import { EMPTY } from '../fixtures';

const SCAN = { width: 4000, height: 3000 };

it('cuts each photo out of the scan as large as it lies there', () => {
  // Found on a picture half as large.
  const box = scanBox(
    { x: 500, y: 400, width: 600, height: 400, angle: 7 },
    { width: 2000, height: 1500 },
  );
  const photo = photoOfScan(EMPTY, box, SCAN);
  if (!photo) throw new Error('None was made.');
  const size = layerCanvas(photo, SCAN);
  expect(size).toEqual({ width: 1200, height: 800 });
  const corners = perspectiveCropOf(photo)?.corners;
  // The top left corner, turned 7° about the middle.
  const [cos, sin] = [Math.cos(0.1221730476), Math.sin(0.1221730476)];
  expect(corners?.[0].x).toBeCloseTo((1000 - 600 * cos + 400 * sin) / 4000, 5);
  expect(corners?.[0].y).toBeCloseTo((800 - 600 * sin - 400 * cos) / 3000, 5);
});

it('makes nothing of a box that holds nothing', () => {
  const box = { x: 0.2, y: 0.2, width: 0, height: 0.5, rotation: 0 };
  expect(photoOfScan(EMPTY, box, SCAN)).toBeNull();
});

it('numbers them after the scan, passing by names there are', () => {
  expect(scanNames('Family 1974.tif', 3)).toEqual([
    'Family 1974 1.tif',
    'Family 1974 2.tif',
    'Family 1974 3.tif',
  ]);
  expect(scanNames('scan.jpg', 2, ['scan 1.jpg'])).toEqual([
    'scan 2.jpg',
    'scan 3.jpg',
  ]);
  expect(scanNames('scan', 1)).toEqual(['scan 1']);
});
