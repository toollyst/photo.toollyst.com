import type { Page } from '@playwright/test';

import { expect, photo, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  decode,
  exported,
  newCanvas,
  openImage,
  photoOf,
  photos,
  refused,
  start,
  textOf,
  undo,
} from '../agent';

/*
 * Vectors: text into shapes, a path's points, SVG files brought in as
 * layers, and designs saved as SVG (shapes as vectors, text as its letters
 * or a picture of its own). Ported from vectors.spec.ts and svg.spec.ts,
 * without their screens. The fonts' files for outlines are stood in for
 * (`outlineFonts`: a font whose letters are boxes).
 */

/** A white 400 × 300 canvas named "poster". */
async function poster(page: Page) {
  await start(page);
  return newCanvas(page, 400, 300, '#ffffff', 'poster');
}

const layers = async (page: Page) =>
  textOf((await photoOf(page, null, 'layers')).layers);

const TEXT = {
  text: 'SALE',
  font: 'g:Inter',
  color: '#ff0000',
  position: 'free',
  placement: box(0.1, 0.1, 0.6, 0.3),
};

const toPath = (page: Page, id: string) =>
  call(page, 'layer', {
    photoId: null,
    id,
    action: 'to_path',
    name: null,
    with: null,
  });

test('Google-font text becomes one path of its letters, and undo brings the text back', async ({
  page,
  outlineFonts,
}) => {
  await poster(page);
  const { stepId } = await addLayer(page, 'layer:text', TEXT);
  expect(await toPath(page, stepId as string)).toMatchObject({
    changed: true,
    did: 'Convert text to shapes',
  });
  expect(outlineFonts.some((url) => url.includes('@fontsource/inter@'))).toBe(
    true,
  );
  const listed = await layers(page);
  expect(listed).not.toContain('layer:text');
  expect(listed.match(/layer:path/g)).toHaveLength(1);
  // The path is filled in the text's color.
  expect(listed).toContain('#ff0000');
  await undo(page);
  expect(await layers(page)).toContain('layer:text');
});

test('text in a device font says it can’t become shapes', async ({ page }) => {
  await poster(page);
  const { stepId } = await addLayer(page, 'layer:text', {
    ...TEXT,
    font: 'sans',
  });
  const why = await refused(page, 'layer', {
    photoId: null,
    id: stepId,
    action: 'to_path',
    name: null,
    with: null,
  });
  expect(why).toContain('Google font');
});

const LINE = {
  placement: box(0.2, 0.2, 0.6, 0.6),
  stroke: '#000000',
  strokeWidth: 2,
  path: [
    {
      closed: false,
      points: [
        { x: 0, y: 0.5, in: null, out: null },
        { x: 1, y: 0.5, in: null, out: null },
      ],
    },
  ],
};

const edit = (page: Page, stepId: string, more: Record<string, unknown>) =>
  call(page, 'edit_path', {
    points: null,
    axis: null,
    photoId: null,
    stepId,
    action: 'reverse',
    subpath: null,
    point: null,
    with: null,
    ...more,
  });

/** How many points a path has, in all its parts. */
async function pointsOf(page: Page, stepId: string) {
  const { path } = (await photoOf(page, null, stepId)).values as {
    path: { points: unknown[] }[];
  };
  return path.reduce((sum, part) => sum + part.points.length, 0);
}

test('a path’s points are added, cut, joined and closed', async ({ page }) => {
  await poster(page);
  const id = (await addLayer(page, 'layer:path', LINE)).stepId as string;
  expect(await pointsOf(page, id)).toBe(2);
  const added = await edit(page, id, { action: 'add_point', point: 0.5 });
  expect(added).toMatchObject({ changed: true, did: 'Add point' });
  expect(await pointsOf(page, id)).toBe(3);
  // ⌘Z's own path takes it out again.
  await undo(page);
  expect(await pointsOf(page, id)).toBe(2);
  await edit(page, id, { action: 'add_point', point: 0.5 });

  const cut = await edit(page, id, { action: 'cut', point: 1 });
  expect(cut.changed).toBe(true);
  const joined = await edit(page, id, {
    action: 'join',
    subpath: 0,
    point: 1,
    with: { stepId: id, subpath: 1, point: 0 },
  });
  expect(joined.did).toBe('Join path ends');
  const closed = await edit(page, id, { action: 'close' });
  expect(closed.did).toBe('Close path');
  expect(await layers(page)).toContain('"closed":true');
});

const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <g id="Logo">
    <rect x="10" y="10" width="80" height="40" fill="#ff0000"/>
    <circle cx="150" cy="50" r="30" fill="#0000ff"/>
    <image x="0" y="0" width="10" height="10" href="https://example.com/a.png"/>
  </g>
  <text x="20" y="90" font-family="Inter" font-size="16" fill="#000000">Hello</text>
  <mask id="m"><rect width="10" height="10" fill="white"/></mask>
  <g mask="url(#m)"><path d="M0 0 L10 0 L5 5 Z"/></g>
</svg>`;

test('an SVG file’s mask, pattern and drop shadow come in as layers that draw them', async ({
  page,
}) => {
  await start(page);
  const opened = await call(page, 'open_image', {
    name: 'effects.svg',
    mimeType: 'image/svg+xml',
    data: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">
      <rect width="200" height="200" fill="#ffffff"/>
      <mask id="half"><rect width="100" height="200" fill="white"/></mask>
      <rect width="200" height="60" fill="#ff0000" mask="url(#half)"/>
      <pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse">
        <rect x="5" y="5" width="10" height="10" fill="#0000ff"/>
      </pattern>
      <rect y="80" width="200" height="40" fill="url(#dots)"/>
      <filter id="drop"><feDropShadow dx="0" dy="10" stdDeviation="1" flood-color="#000" flood-opacity="1"/></filter>
      <rect x="50" y="140" width="100" height="20" fill="#00ff00" filter="url(#drop)"/>
    </svg>`,
    photoId: null,
  });
  expect(opened.skipped).toEqual([]);
  const at = (x: number, y: number) => [x / 200, y / 200] as [number, number];
  const [shown, masked, dot, between, nextDot, green, shadow] = await colorsAt(
    page,
    [
      at(50, 30),
      at(150, 30),
      at(10, 90),
      at(20, 100),
      at(30, 110),
      at(100, 150),
      at(100, 166),
    ],
  );
  // Half the red band shows through the mask.
  expect(shown).toEqual([255, 0, 0]);
  expect(masked).toEqual([255, 255, 255]);
  // The pattern's squares, every 20 px, the space between them clear.
  expect(dot).toEqual([0, 0, 255]);
  expect(between).toEqual([255, 255, 255]);
  expect(nextDot).toEqual([0, 0, 255]);
  // The green bar and its shadow 10 px under it.
  expect(green).toEqual([0, 255, 0]);
  expect(shadow[0]).toBeLessThan(60);
  expect(shadow[1]).toBeLessThan(60);
});

test('an SVG file’s lighting filter comes in whole, as an SVG filter on its layer', async ({
  page,
}) => {
  await start(page);
  const opened = await call(page, 'open_image', {
    name: 'lit.svg',
    mimeType: 'image/svg+xml',
    data: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">
      <rect width="200" height="200" fill="#ffffff"/>
      <filter id="lit">
        <feDiffuseLighting lighting-color="#ff0000"><feDistantLight elevation="90"/></feDiffuseLighting>
        <feComposite in2="SourceAlpha" operator="in"/>
      </filter>
      <rect x="50" y="50" width="100" height="100" fill="#0000ff" filter="url(#lit)"/>
    </svg>`,
    photoId: null,
  });
  expect(opened.skipped).toEqual([]);
  expect(textOf(await photoOf(page, null, 'layers'))).toContain(
    'layer:svg-filter',
  );
  const at = (x: number, y: number) => [x / 200, y / 200] as [number, number];
  // Lit from straight above, the flat square shows the light's color.
  expect(await colorsAt(page, [at(100, 100), at(20, 20)])).toEqual([
    [255, 0, 0],
    [255, 255, 255],
  ]);
});

test('an SVG file’s color filters come in as a Channel mixer on the layer, in sRGB or linear light', async ({
  page,
}) => {
  await start(page);
  const opened = await call(page, 'open_image', {
    name: 'colors.svg',
    mimeType: 'image/svg+xml',
    data: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">
      <rect width="200" height="200" fill="#ffffff"/>
      <rect width="100" height="100" fill="#ff0000" style="filter: grayscale(1)"/>
      <rect x="100" width="100" height="100" fill="#ff0000" style="filter: invert(1) opacity(0.5)"/>
      <filter id="m" color-interpolation-filters="sRGB">
        <feColorMatrix type="hueRotate" values="180"/>
      </filter>
      <rect y="100" width="100" height="100" fill="#ff0000" filter="url(#m)"/>
      <filter id="l"><feColorMatrix type="saturate" values="0"/></filter>
      <rect x="100" y="100" width="100" height="100" fill="#ff0000" filter="url(#l)"/>
    </svg>`,
    photoId: null,
  });
  expect(opened.skipped).toEqual([]);
  const [gray, inverted, turned, light] = await colorsAt(page, [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.25, 0.75],
    [0.75, 0.75],
  ]);
  // Red's gray: 21% of full.
  expect(gray.every((c) => Math.abs(c - 54) <= 3)).toBe(true);
  // Cyan at half over white.
  expect(inverted[0]).toBeLessThan(140);
  expect(inverted[0]).toBeGreaterThan(115);
  expect(Math.min(inverted[1], inverted[2])).toBeGreaterThan(250);
  // Red turned half way round: greenish blue.
  expect(turned[0]).toBeLessThan(30);
  expect(turned[1]).toBeGreaterThan(80);
  // The same gray in linear light, SVG's default: 21% of the light.
  expect(
    light.every((c) => Math.abs(c - 127) <= 3),
    `${light}`,
  ).toBe(true);
  expect(JSON.stringify(await photoOf(page, null, 'layers'))).toContain(
    'layer:channel-mixer',
  );
});

test('an SVG file opens as a canvas with its drawing as layers, or onto a photo as proposed layers', async ({
  page,
}) => {
  const target = await poster(page);
  const opened = await call(page, 'open_image', {
    name: 'mark.svg',
    mimeType: 'image/svg+xml',
    data: DRAWING,
    photoId: null,
  });
  // A layer per top-level group: the logo, the text, the masked path.
  expect(opened.layerIds).toHaveLength(3);
  // The linked picture did not come in, and the agent is told; the mask
  // is a hidden layer the path's layer is clipped by.
  expect(opened.skipped).toEqual([
    'linked pictures (only pictures inside the file come in)',
  ]);
  expect(await photos(page)).toHaveLength(2);
  const read = await layers(page);
  expect(read).toContain('"name":"Logo"');
  expect(read).toContain('layer:shape');
  expect(read).toContain('layer:text');
  expect(read).toContain('"name":"Mask"');

  // As base64, onto the poster: proposed, not done.
  const placed = await call(
    page,
    'open_image',
    {
      name: 'mark.svg',
      mimeType: 'image/svg+xml',
      data: Buffer.from(DRAWING).toString('base64'),
      photoId: target,
    },
    'propose',
  );
  expect(placed).toMatchObject({
    changed: true,
    proposed: true,
    did: 'Import mark',
  });
  expect((await photoOf(page, target)).proposed).toBe(true);
});

/** The SVG an agent gets, as text. */
async function svgOf(page: Page) {
  const file = await exported(page, { format: 'svg' });
  expect(file.mimeType).toBe('image/svg+xml');
  return { ...file, text: file.bytes.toString('utf8') };
}

const RED_BOX = {
  shape: 'rect',
  fill: '#ff0000',
  placement: box(0.1, 0.1, 0.4, 0.4),
};

test('a design saves as SVG: shapes as vectors, device-font text as its own picture', async ({
  page,
}) => {
  await poster(page);
  await addLayer(page, 'layer:shape', RED_BOX);
  await addLayer(page, 'layer:text', {
    text: 'HELLO',
    position: 'free',
    color: '#000000',
    placement: box(0.55, 0.6, 0.4, 0.3),
  });
  const svg = await svgOf(page);
  expect(svg.name).toBe('poster.svg');
  const { text } = svg;
  expect(text).toContain('viewBox="0 0 400 300"');
  // The blank canvas is a plain color, not a picture.
  expect(text).toContain('<rect width="400" height="300" fill="#ffffff"/>');
  // The box is a vector, where it sits.
  expect(text).toContain('<g transform="translate(120 90)"><path d="M -80 -60');
  expect(text).toContain('fill="#ff0000"');
  // The text is one picture, cut to where it draws.
  expect(text.match(/<image /g)).toHaveLength(1);
  expect(text).toContain('xlink:href="data:image/png;base64,');

  const [boxColor, blank] = (
    await decode(page, svg, [
      [0.3, 0.3],
      [0.9, 0.1],
    ])
  ).pixels;
  expect(boxColor.slice(0, 3)).toEqual([255, 0, 0]);
  expect(blank.slice(0, 3)).toEqual([255, 255, 255]);
  // Somewhere across the text's middle there is ink.
  const row = (
    await decode(
      page,
      svg,
      Array.from({ length: 40 }, (_, index) => [0.56 + index * 0.0095, 0.75]),
    )
  ).pixels;
  expect(row.some(([r, g, b]) => r + g + b < 200)).toBe(true);
});

test('a photo with a shape saves as SVG over the photo as one picture', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('beach.png', 160, 120));
  await addLayer(page, 'layer:shape', RED_BOX);
  const { name, text } = await svgOf(page);
  expect(name).toBe('beach.svg');
  // The photo is the picture under the box, as a PNG since it came as one.
  expect(text.match(/<image /g)).toHaveLength(1);
  expect(text).toContain('width="160" height="120" preserveAspectRatio="none"');
  expect(text).toContain('<path d="M -32 -24');
});

test('a photo under an opaque fill is left out of the SVG and the PDF', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('scan.png', 160, 120));
  // The paper stock over the whole picture, and the ink on it.
  await addLayer(page, 'layer:fill', { color: '#f2e8d5' });
  await addLayer(page, 'layer:shape', RED_BOX);
  const { text } = await svgOf(page);
  // Nothing under the fill shows: no picture of the photo, only vectors.
  expect(text.match(/<image /g)).toBeNull();
  expect(text).toContain('fill="#f2e8d5"');
  expect(text).toContain('fill="#ff0000"');
  const pdf = await exported(page, { format: 'pdf' });
  expect(pdf.bytes.toString('latin1')).not.toContain('/Subtype /Image');
});

test('an ellipse is an arc in the SVG', async ({ page }) => {
  await poster(page);
  await addLayer(page, 'layer:shape', { ...RED_BOX, shape: 'ellipse' });
  expect((await svgOf(page)).text).toContain(' A 80 60 0 1 1 ');
});

test('text in a Google font goes into an SVG as its letters', async ({
  page,
}) => {
  await poster(page);
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.6, 0.6, 0.2, 0.2),
  });
  await addLayer(page, 'layer:text', TEXT);
  const { text } = await svgOf(page);
  // No picture of the text: its letters are a filled path.
  expect(text.match(/<image /g)).toBeNull();
  expect(text).toContain('fill="#ff0000"');
  expect(text.match(/<path /g)?.length ?? 0).toBeGreaterThanOrEqual(2);
});

test('an SVG file’s transfer functions, shadow spread and one-color fill come in', async ({
  page,
}) => {
  await start(page);
  const opened = await call(page, 'open_image', {
    name: 'more.svg',
    mimeType: 'image/svg+xml',
    data: `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">
      <rect width="200" height="200" fill="#ffffff"/>
      <filter id="t" color-interpolation-filters="sRGB"><feComponentTransfer>
        <feFuncR type="table" tableValues="1 0"/><feFuncG type="table" tableValues="1 0"/><feFuncB type="table" tableValues="1 0"/>
      </feComponentTransfer></filter>
      <rect width="100" height="100" fill="#ff0000" filter="url(#t)"/>
      <filter id="o"><feFlood flood-color="#0000ff" result="c"/><feComposite in="c" in2="SourceAlpha" operator="in"/></filter>
      <rect x="100" width="100" height="100" fill="#000000" filter="url(#o)"/>
      <filter id="s"><feMorphology radius="10" operator="dilate" in="SourceAlpha"/><feGaussianBlur stdDeviation="1"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <rect x="40" y="140" width="40" height="20" fill="#00ff00" filter="url(#s)"/>
    </svg>`,
    photoId: null,
  });
  expect(opened.skipped).toEqual([]);
  const [inverted, overlaid, grown, beyond] = await colorsAt(page, [
    [0.25, 0.25],
    [0.75, 0.25],
    // 6 px past the bar: inside its 10 px spread.
    [0.2, 0.67],
    [0.6, 0.67],
  ]);
  // Red through inverting tables: cyan.
  expect(inverted[0]).toBeLessThan(8);
  expect(Math.min(inverted[1], inverted[2])).toBeGreaterThan(247);
  expect(overlaid).toEqual([0, 0, 255]);
  // The shadow reaches out solid, then fades.
  expect(Math.max(...grown)).toBeLessThan(60);
  expect(beyond).toEqual([255, 255, 255]);
  // The transfer stays the file's own filter, worked out per pixel.
  const layers = JSON.stringify(await photoOf(page, null, 'layers'));
  expect(layers).toContain('layer:svg-filter');
  expect(layers).not.toContain('layer:lut');
});
