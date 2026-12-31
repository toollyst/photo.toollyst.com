import { expect, test } from '../../fixtures';
import { call, decode, exported, pngSize, start, unzip } from '../agent';

/*
 * Fifty pages moved and laid out with what is on them are fifty files, each
 * the page as it is (docs/build/items/S-80.md).
 */

const COUNT = 50;
/** A color of its own for each page. */
const colorOf = (i: number) => [(i * 5) % 256, 200 - i * 3, (i * 37) % 256];
const hex = (rgb: readonly number[]) =>
  `#${rgb.map((n) => n.toString(16).padStart(2, '0')).join('')}`;

test('fifty pages, one of them dragged away, are fifty files as they are seen', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page);
  const made = (await call(page, 'run', {
    timeoutSeconds: 100,
    code: `await photo.newCanvas({ width: 60, height: 40, background: '#ffffff', name: 'many', pages: ${COUNT}, gap: 10 });
      const { artboards } = await photo.artboards({ action: 'list' });
      const colors = ${JSON.stringify(Array.from({ length: COUNT }, (_, i) => hex(colorOf(i))))};
      for (const [i, { box: [x, y, width, height] }] of artboards.entries()) {
        await photo.addLayer({ toolId: 'layer:shape', layerId: null, values: {
          shape: 'rect', fill: colors[i], placement: { x, y, width, height, rotation: 0 },
        } });
      }
      await photo.arrangeArtboards({ action: 'rows', columns: 7, gap: 20 });
      await photo.arrangeArtboards({ action: 'move', which: [3], by: [-600, 35] });
      return (await photo.artboards({ action: 'list' })).artboards.length;`,
  })) as { value: number };
  expect(made.value).toBe(COUNT);
  const file = await exported(page);
  const files = unzip(file.bytes);
  expect(files).toHaveLength(COUNT);
  for (const [i, { bytes }] of files.entries()) {
    expect(pngSize(bytes)).toEqual({ width: 60, height: 40 });
    const { pixels } = await decode(
      page,
      { base64: bytes.toString('base64'), mimeType: 'image/png' },
      [
        [0.05, 0.05],
        [0.5, 0.5],
        [0.95, 0.95],
      ],
    );
    for (const pixel of pixels) {
      expect(pixel.slice(0, 3), `page ${i + 1}`).toEqual(colorOf(i));
    }
  }
});
