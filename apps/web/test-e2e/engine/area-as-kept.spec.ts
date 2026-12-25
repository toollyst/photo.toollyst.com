import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { addLayer, call, exported, newCanvas, start } from './agent';

/*
 * Masks kept by photos from before a selection's edge was refined as it is
 * now: they are drawn to the byte as they were then. Every shape and layer
 * lies on whole pixels, so what is told here is the engine's own arithmetic,
 * the same wherever it runs. The digests were read off the build of the day
 * before (321da43a).
 */

const W = 300;
const H = 200;

const rect = (x: number, y: number, width: number, height: number) => ({
  x: x / W,
  y: y / H,
  width: width / W,
  height: height / H,
});
const DRAWN = {
  parts: [{ op: 'add', shape: { kind: 'rect', rect: rect(60, 40, 160, 100) } }],
  feather: 0,
  invert: false,
};
const REFINE = {
  kind: 'refine',
  radius: 4,
  smooth: 30,
  contrast: 20,
  shift: 15,
};

const KEPT: [name: string, area: object, digest: string][] = [
  [
    'widened and smoothed',
    {
      ...DRAWN,
      modify: [
        { kind: 'expand', amount: 2.5 },
        { kind: 'smooth', amount: 6 },
      ],
    },
    '664039d4fd5e16bd117dbc75b4ba8e8591d4b1800468c9ea271b361f099cf9e5',
  ],
  [
    'an edge refined',
    { ...DRAWN, modify: [REFINE] },
    '198b213de0657fa4fa4780aba0899ccad31c5e0ecf8499a5b5e52e0216367edc',
  ],
  [
    'an edge refined in a box',
    { ...DRAWN, modify: [{ ...REFINE, within: rect(140, 20, 120, 90) }] },
    'e353237166d57f01c00727bf4af731b463afc53a9ba739091e578682b2f6996d',
  ],
  [
    'an edge refined, softened and inverted, pushed as a whole',
    {
      parts: [
        {
          op: 'add',
          shape: {
            kind: 'moved',
            area: { ...DRAWN, feather: 3, invert: true, modify: [REFINE] },
            matrix: [1, 0, 0, 1, 7 / W, -5 / H],
          },
        },
      ],
      feather: 0,
      invert: false,
    },
    '6f1570014703b99edca22fc4dac39ef815c912f39d7ab2d0552e2f3ec541a22d',
  ],
  [
    'grown by color, narrowed, and its border',
    {
      ...DRAWN,
      modify: [
        { kind: 'grow', tolerance: 40 },
        { kind: 'contract', amount: 1.5 },
        { kind: 'border', amount: 4 },
      ],
    },
    'c1efffed63d4937cb342704cc2ec70bc4ec39459c009fb388d96f40bac5336bb',
  ],
];

/** The exported picture's pixels, by digest. */
async function drawn(page: Page) {
  const { base64, mimeType } = await exported(page);
  return page.evaluate(
    async ({ base64, mimeType }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: mimeType }),
      );
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, width, height);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
    },
    { base64, mimeType },
  );
}

test('masks kept from before are drawn as they were', async ({ page }) => {
  await start(page);
  await newCanvas(page, W, H, '#e0d8c8');
  // Something for an edge to be found in, and for colors to grow over.
  for (const [fill, placement] of [
    ['#7a3020', rect(66, 45, 150, 91)],
    ['#8a4030', rect(180, 60, 60, 20)],
    ['#203a7a', rect(50, 120, 40, 40)],
  ] as const) {
    await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill,
      placement: { ...placement, rotation: 0 },
    });
  }
  const { stepId } = await addLayer(page, 'layer:fill', { color: '#000000' });
  const found: string[] = [];
  for (const [, area] of KEPT) {
    await call(page, 'set_values', {
      photoId: null,
      stepId,
      values: { mask: 'area', maskSelection: area },
    });
    found.push(await drawn(page));
  }
  expect(found).toEqual(KEPT.map(([, , digest]) => digest));
});
