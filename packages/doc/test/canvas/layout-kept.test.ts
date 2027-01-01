import { expect, it } from 'vitest';

import {
  type DocumentLayout,
  type PhotoDocument,
  setPerspectiveGrid,
} from '../../src';
import { layoutOf } from '../../src/history/version';
import { after, EMPTY } from '../fixtures';

const frame = { width: 600, height: 400 };
const grid = (photo: PhotoDocument) =>
  after(photo, setPerspectiveGrid(photo, { points: 2 }, frame)).layout
    ?.perspective;

it('all a layout has is read back as it was kept', () => {
  const perspective = grid(EMPTY);
  if (!perspective) throw new Error('no grid');
  // Every part of it, so a new one that isn't read is missed here.
  const all: Required<DocumentLayout> = {
    guides: [{ id: 'g', axis: 'x', at: 20 }],
    slants: [{ id: 's', x: 10, y: 20, angle: 30 }],
    grid: { every: 50, subdivisions: 4, visible: true },
    snap: false,
    units: 'mm',
    ppi: 300,
    bleed: 9,
    perspective,
    ground: { horizon: 180, camera: 1.5 },
    color: { intent: 'absolute', blackPoint: false },
    zero: { x: 5, y: 6 },
    counts: [
      {
        id: 'c',
        name: 'Birds',
        color: '#00ff00',
        visible: false,
        marker: 6,
        label: 14,
        points: [{ x: 1, y: 2 }],
      },
    ],
    samples: { points: [{ id: 'p', x: 30.5, y: 40 }], size: 11 },
    scale: { pixels: 10, length: 1, unit: 'µm' },
    records: [
      {
        id: 'r',
        name: 'Wing',
        of: 'line',
        unit: 'µm',
        values: { length: 4, angle: 12 },
      },
    ],
    slices: [
      {
        id: 'b',
        name: 'Corner',
        box: { x: 0, y: 0, width: 20, height: 20 },
      },
      {
        id: 'l',
        name: 'Icon',
        of: 'step',
        alone: true,
        room: { width: 24, height: 24 },
      },
    ],
    sliceScales: [{ scale: 2, suffix: '@2x', format: 'png' }],
    clippingPath: 'a',
    light: { angle: 45, altitude: 60 },
    blends: [
      {
        id: 'n',
        from: 'a',
        to: 'z',
        steps: ['m'],
        spacing: { kind: 'steps', count: 1 },
        frame,
      },
    ],
    views: [
      {
        id: 'view',
        name: 'Eye',
        zoom: 2,
        x: 40,
        y: 50,
        turn: 30,
        flipped: true,
      },
    ],
    onPath: [
      {
        id: 'o',
        path: 'way',
        ids: ['a'],
        start: 10,
        rotate: true,
        align: 'top',
        turns: [5],
        frame,
      },
    ],
  };
  expect(layoutOf(JSON.parse(JSON.stringify(all)))).toEqual(all);
  // Samples that don't read are left out, and a size none can be is one it can.
  expect(
    layoutOf({ samples: { points: [{ id: 'p', x: '3', y: 4 }], size: 4 } }),
  ).toEqual({ samples: { points: [], size: 5 } });
});
