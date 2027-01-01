import { writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import { addLayer, box, call, exported, newCanvas, start } from '../agent';

/*
 * Spot colors: swatches printed with an ink of their own are on plates of
 * their own in a PDF, by name and by how much of them there is, whether
 * they are drawn as vectors or are part of a picture.
 */

const RED = '#c8102f';

/** A swatch of an ink; its id. */
async function ink(page: Page, swatch: Record<string, unknown>) {
  const { id } = await call(page, 'swatches', {
    photoId: null,
    kind: 'swatch',
    action: 'set',
    id: null,
    name: null,
    swatch,
    style: null,
    to: null,
  });
  return id as string;
}

const wear = (page: Page, id: string, layers: string[]) =>
  call(page, 'swatches', {
    photoId: null,
    kind: 'swatch',
    action: 'apply',
    id,
    name: null,
    swatch: null,
    style: null,
    to: { layers },
  });

const overprint = (page: Page, id: string) =>
  call(page, 'layer', {
    photoId: null,
    id,
    action: 'overprint',
    with: null,
    name: null,
  });

const rect = async (
  page: Page,
  at: [number, number, number, number],
  values: Record<string, unknown> = {},
) => {
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(...at),
    ...values,
  });
  return stepId as string;
};

/** A PDF's objects, by number: what each says, and its stream. */
function objects(file: Buffer) {
  const text = file.toString('latin1');
  const found = new Map<number, { says: string; stream: Buffer | null }>();
  for (const match of text.matchAll(/(\d+) 0 obj\n/g)) {
    const start = match.index + match[0].length;
    const end = text.indexOf('endobj', start);
    const body = text.slice(start, end);
    const at = body.indexOf('stream\n');
    const length = Number(/\/Length (\d+)/.exec(body)?.[1] ?? 0);
    found.set(Number(match[1]), {
      says: at < 0 ? body : body.slice(0, at),
      stream:
        at < 0 ? null : file.subarray(start + at + 7, start + at + 7 + length),
    });
  }
  return found;
}

/** The pictures of an ink in the file: how large each is, and how much of it (0–255) is in its middle. */
function inkPictures(file: Buffer, name: string) {
  const all = objects(file);
  const [space] =
    [...all].find(([, { says }]) =>
      says.startsWith(`[/Separation /${name} `),
    ) ?? [];
  return [...all.values()].flatMap(({ says, stream }) => {
    if (!stream || !says.includes(`/ColorSpace ${space} 0 R`)) return [];
    const [width, height] = ['Width', 'Height'].map((key) =>
      Number(new RegExp(`/${key} (\\d+)`).exec(says)?.[1]),
    );
    const amounts = inflateSync(stream);
    return [
      {
        width,
        height,
        middle: amounts[Math.floor(height / 2) * width + Math.floor(width / 2)],
      },
    ];
  });
}

const pdf = async (page: Page, format: 'pdf' | 'pdfx' = 'pdf') =>
  (await exported(page, { format })).bytes;

test('a spot color is on a plate of its own, by its name and how much of it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300);
  const whole = await ink(page, {
    color: RED,
    ink: { name: 'Brand Red', cmyk: [0, 100, 80, 10] },
  });
  const half = await ink(page, { ink: { name: 'Brand Red', tint: 50 } });
  const first = await rect(page, [0.1, 0.1, 0.3, 0.3]);
  const second = await rect(page, [0.5, 0.1, 0.3, 0.3]);
  const third = await rect(page, [0.1, 0.5, 0.3, 0.3], { fill: RED });
  await wear(page, whole, [first]);
  await wear(page, half, [second]);
  for (const format of ['pdf', 'pdfx'] as const) {
    const text = (await pdf(page, format)).toString('latin1');
    expect(text).toContain(
      '[/Separation /Brand#20Red /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0.8 0.1] /N 1 >>]',
    );
    expect(text).toContain('/Ink0 cs 1 scn');
    expect(text).toContain('/Ink0 cs 0.5 scn');
    // One that only looks like it is mixed from the four.
    expect(text.match(/0\.784 0\.063 0\.184 (rg|sc)/g)).toHaveLength(1);
    expect(text).not.toContain('/OP true');
  }
  await overprint(page, first);
  expect((await pdf(page)).toString('latin1')).toContain('/OP true /op true');
  expect(third).toBeTruthy();
});

test('an ink in what goes in as a picture is on its plate too, and not in the picture', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300);
  const whole = await ink(page, { color: RED, ink: { name: 'Red' } });
  const pale = await ink(page, { ink: { name: 'Red', tint: 40 } });
  const first = await rect(page, [0.1, 0.1, 0.3, 0.3]);
  const second = await rect(page, [0.5, 0.1, 0.3, 0.3]);
  await wear(page, whole, [first]);
  await wear(page, pale, [second]);
  // Over everything: what is under it is one picture.
  await addLayer(page, 'layer:vignette', { amount: -5 });
  const file = await pdf(page);
  if (process.env.KEEP_PDF) writeFileSync(process.env.KEEP_PDF, file);
  const [plate, ...more] = inkPictures(file, 'Red');
  expect(more).toHaveLength(0);
  // From the left of one to the right of the other.
  expect(plate.width).toBeGreaterThanOrEqual(280);
  expect(plate.width).toBeLessThan(300);
  // Between them, no ink.
  expect(plate.middle).toBe(0);
});

test('without a spot color the file is as it was', async ({ page }) => {
  await start(page);
  await newCanvas(page, 200, 200);
  await rect(page, [0.1, 0.1, 0.3, 0.3], { fill: RED });
  const text = (await pdf(page)).toString('latin1');
  expect(text).not.toContain('Separation');
  expect(text).toContain('0.784 0.063 0.184 rg');
});
