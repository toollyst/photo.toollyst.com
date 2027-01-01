import { callTool, expect, test } from '../../fixtures';
import { addLayer, call } from '../agent';
import { startWithEveryModel } from '../models/every-model';
import { drawn, idle, isSaved, reopened } from '../models/kept';

/*
 * How a photo was made, as a video, of a work closed and opened again: with
 * what a model took out of it and put back, and no model asked
 * (docs/build/items/N-29.md).
 */

test.use({ diskProfile: true });
test.describe.configure({ timeout: 150_000 });

test('a work opened again shows all that was done to it, and no model runs', async ({
  page,
}) => {
  const model = await startWithEveryModel(page);
  const { photoId } = await drawn(
    page,
    model,
    [600, 400],
    async (page, photoId) => {
      const { stepId } = await addLayer(page, 'layer:denoise', {
        strength: 60,
      });
      await idle(page);
      await call(page, 'remove', { photoId, id: stepId });
      await addLayer(page, 'layer:adjust', { exposure: 30 });
    },
  );
  await expect.poll(() => isSaved(page), { timeout: 30_000 }).toBe(true);
  const runs = { ...model.runs };
  await reopened(page);
  const made = await callTool(
    page,
    'work_video',
    {
      photoId,
      seconds: 2,
      follow: true,
      short: null,
      quality: null,
      save: null,
    },
    'ask',
  );
  expect(made.isError, made.text).toBeFalsy();
  expect(JSON.parse(made.text)).toMatchObject({ edits: 3, seconds: 2 });
  expect(JSON.parse(made.text).note).toBeUndefined();
  expect(model.runs).toEqual(runs);
});
