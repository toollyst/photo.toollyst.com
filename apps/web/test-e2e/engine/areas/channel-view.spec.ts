import type { Page } from '@playwright/test';

import { callTool, expect, test } from '../../fixtures';
import { addLayer, box, call, decode, near, newCanvas, start } from '../agent';

/*
 * Photoshop's Channels panel as an agent looks at it (render_photo's
 * channel): one color channel or the transparency in gray, the selection as
 * Quick Mask shows it, and a saved channel white on black. The photo is
 * not changed by looking.
 */

const LEFT_RIGHT: [number, number][] = [
  [0.25, 0.5],
  [0.75, 0.5],
];

/** The two halves of the photo as render_photo shows them through `channel`. */
async function shown(page: Page, channel: string) {
  const looked = await callTool(
    page,
    'render_photo',
    { photoId: null, longestSide: 200, region: null, channel },
    'ask',
  );
  const [image] = looked.content as unknown as {
    data: string;
    mimeType: string;
  }[];
  const { pixels } = await decode(
    page,
    { base64: image.data, mimeType: image.mimeType },
    LEFT_RIGHT,
  );
  return pixels;
}

test('a color channel, the transparency, the selection and a saved channel', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, 'transparent');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff8000',
    placement: box(0, 0, 0.5, 1),
  });

  const [red, none] = await shown(page, 'red');
  expect(near(red, [255, 255, 255], 4)).toBe(true);
  expect(near(none, [0, 0, 0], 4)).toBe(true);
  const [green] = await shown(page, 'green');
  expect(near(green, [128, 128, 128], 4)).toBe(true);
  const [solid, clear] = await shown(page, 'alpha');
  expect(near(solid, [255, 255, 255], 4)).toBe(true);
  expect(near(clear, [0, 0, 0], 4)).toBe(true);

  await call(page, 'select_area', {
    photoId: null,
    kind: 'rect',
    how: 'replace',
    xy: [0.5, 0, 0.5, 1],
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
  });
  // Quick Mask: red over what is not selected, the rest as it is.
  const [masked, selected] = await shown(page, 'selection');
  expect(masked[0]).toBeGreaterThan(240);
  expect(masked[1]).toBeLessThan(90);
  expect(selected[3]).toBeLessThan(10);

  await call(page, 'channels', {
    photoId: null,
    action: 'save',
    id: null,
    name: 'Right',
    how: null,
  });
  const [out, inside] = await shown(page, 'Right');
  expect(near(out, [0, 0, 0], 4)).toBe(true);
  expect(near(inside, [255, 255, 255], 4)).toBe(true);

  // Looking left the photo as it was.
  const photo = await call(
    page,
    'get_photo',
    { photoId: null, detail: null },
    'ask',
  );
  expect(JSON.stringify(photo)).not.toContain('apply-image');
});
