import { expect, stubRawDecoder, test } from '../../fixtures';
import { colorsAt, openImage, start } from '../agent';

/*
 * Camera RAW opens as Lightroom starts it: decoded by LibRaw (a stand-in
 * here), its linear light brought up and its highlights rolled off.
 */

test('a camera RAW opens developed', async ({ page }) => {
  const asked = await stubRawDecoder(page);
  await start(page);
  const opened = await openImage(page, {
    name: 'shot.ARW',
    mimeType: 'image/x-raw',
    buffer: Buffer.from('not a real sensor, the stand-in reads none'),
  });
  expect(asked.count).toBeGreaterThan(0);
  const [gray, orange] = await colorsAt(
    page,
    [
      [0.125, 0.5],
      [0.875, 0.5],
    ],
    opened,
  );
  // A quarter of the sensor's top brought near white, still gray.
  expect(gray[0]).toBeGreaterThan(230);
  expect(gray[0]).toBeLessThan(255);
  expect(new Set(gray).size).toBe(1);
  // The orange brought up by the same gain, its hue kept.
  expect(orange[0]).toBeGreaterThan(orange[1]);
  expect(orange[1]).toBeGreaterThan(orange[2]);
  expect(orange[0]).toBeGreaterThan(200);
});
