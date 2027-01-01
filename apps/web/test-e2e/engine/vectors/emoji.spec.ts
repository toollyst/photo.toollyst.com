import { expect, test } from '../../fixtures';
import { addLayer, decode, exported, newCanvas, start } from '../agent';

/*
 * Emoji are drawn in one font wherever the picture is made (docs/build/
 * items/N-28.md): the one from Google, before the device's own. Here it is a
 * stand-in, a box for every letter.
 */

const FACE = '\u{1F600}';

function boxFont(): Buffer {
  const { Font, Glyph, Path } = require('opentype.js');
  const path = new Path();
  path.moveTo(100, 0);
  path.lineTo(900, 0);
  path.lineTo(900, 700);
  path.lineTo(100, 700);
  path.close();
  const font = new Font({
    familyName: 'Boxes',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [
      new Glyph({ name: '.notdef', advanceWidth: 500, path: new Path() }),
      new Glyph({
        name: 'face',
        unicode: FACE.codePointAt(0),
        advanceWidth: 1000,
        path,
      }),
    ],
  });
  return Buffer.from(font.toArrayBuffer());
}

test('an emoji is the same picture on any device, in the picture, an SVG and a PDF', async ({
  page,
}) => {
  const body = boxFont();
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('fonts.googleapis.com/css2')) {
      asked.push(new URL(request.url()).searchParams.get('family') ?? '');
    }
  });
  await page.context().route('https://fonts.gstatic.com/stub/**', (route) =>
    route.fulfill({
      contentType: 'font/ttf',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body,
    }),
  );
  await start(page);
  await newCanvas(page, 200, 200);
  await addLayer(page, 'layer:text', {
    text: FACE,
    font: 'sans',
    size: 50,
    color: '#0000ff',
    position: 'free',
    fit: 'wrap',
    placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
  });
  for (const format of [null, 'svg'] as const) {
    const file = await exported(page, { format });
    const { pixels } = await decode(
      page,
      { base64: file.bytes.toString('base64'), mimeType: file.mimeType },
      [
        [0.15, 0.25],
        [0.4, 0.25],
        [0.7, 0.25],
      ],
    );
    // The stand-in's box in the text's color, not a face of the device's.
    expect(pixels.map(([r, g, b]) => [r, g, b])).toEqual([
      [0, 0, 255],
      [0, 0, 255],
      [255, 255, 255],
    ]);
  }
  expect(asked.some((family) => family.startsWith('Noto Color Emoji'))).toBe(
    true,
  );
  // In a PDF it is a picture too: its colors are no outline's.
  const pdf = await exported(page, { format: 'pdf' });
  expect(pdf.bytes.toString('latin1')).toContain('/Subtype /Image');
});
