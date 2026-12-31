import type { StandInFace } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, stubFaceModel, test } from '../../fixtures';
import {
  addLayer,
  call,
  exported,
  newCanvas,
  openImage,
  start,
} from '../agent';

/*
 * Lightroom's assisted culling, as an agent uses it: photos read on the
 * device for soft focus (from their edges) and closed eyes (the face
 * model's points), and which to set aside, then flagged as rejects. The
 * face finder is a stand-in kept as a past download left it: every picture
 * has the face given, eyes open or shut.
 */

/** A checkered photo, sharp or blurred, opened as a photo of its own; its id. */
async function checkered(page: Page, name: string, blurred: boolean) {
  const canvas = await newCanvas(page, 640, 640, '#ffffff', `${name} canvas`);
  await addLayer(page, 'layer:pattern', { pattern: 'checker', size: 10 });
  if (blurred) await addLayer(page, 'layer:blur', { radius: 1.5 });
  const file = await exported(page, { photoId: canvas });
  return openImage(page, {
    name: `${name}.png`,
    mimeType: file.mimeType,
    buffer: file.bytes,
  });
}

const cull = (page: Page, workIds: string[]) =>
  call(page, 'cull', { workIds, eyes: null, focus: null });

const FACE: StandInFace = { x: 0.5, y: 0.5, size: 0.5 };

test('sets aside a soft photo, keeps the sharp one, flags the reject', async ({
  page,
}) => {
  const { downloads } = await stubFaceModel(page, [FACE]);
  await start(page);
  const sharp = await checkered(page, 'sharp', false);
  const soft = await checkered(page, 'soft', true);

  const culled = await cull(page, [sharp, soft]);
  expect(culled.keep).toEqual([sharp]);
  expect(culled.reject).toEqual([
    expect.objectContaining({
      workId: soft,
      reasons: ['out-of-focus'],
      faces: 1,
    }),
  ]);
  expect(downloads.count).toBe(0);

  // Flagged as Lightroom flags its rejects.
  await call(page, 'set_metadata', {
    ids: [soft],
    rating: null,
    flag: 'reject',
    label: null,
    keywords: null,
    addKeywords: null,
    removeKeywords: null,
    title: null,
    caption: null,
    creator: null,
    copyright: null,
  });
  const meta = await call(page, 'get_metadata', { ids: [soft] });
  expect(meta.photos).toEqual([expect.objectContaining({ flag: 'reject' })]);
});

test('sets aside a photo whose subject’s eyes are shut', async ({ page }) => {
  await stubFaceModel(page, [{ ...FACE, closed: true }]);
  await start(page);
  const sharp = await checkered(page, 'blink', false);
  const culled = await cull(page, [sharp]);
  expect(culled).toEqual({
    keep: [],
    reject: [
      expect.objectContaining({ workId: sharp, reasons: ['eyes-closed'] }),
    ],
  });
  // Looking only at focus, it is kept.
  expect(
    await call(page, 'cull', { workIds: [sharp], eyes: false, focus: null }),
  ).toEqual({ keep: [sharp], reject: [] });
});
