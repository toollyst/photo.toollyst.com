import type { Browser, Page } from '@playwright/test';

import { callTool, crc32, makePng, photo } from './fixtures';

/*
 * Samples for Home, made in the test: a project file (.toollyst) as the
 * editor exports it, with how it was made (`making`) added, served where
 * the assets CDN keeps samples. Nothing here is a real CDN file.
 */

type Entry = { name: string; data: Buffer };

/** The files of a ZIP whose files are stored (as project files are). */
function readStored(zip: Buffer): Entry[] {
  const entries: Entry[] = [];
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50; ) {
    const size = zip.readUInt32LE(at + 18);
    const nameLength = zip.readUInt16LE(at + 26);
    const extra = zip.readUInt16LE(at + 28);
    const name = zip.subarray(at + 30, at + 30 + nameLength).toString('utf8');
    const start = at + 30 + nameLength + extra;
    entries.push({ name, data: zip.subarray(start, start + size) });
    at = start + size;
  }
  return entries;
}

/** A ZIP of stored files. */
function storedZip(entries: Entry[]): Buffer {
  const locals: Buffer[] = [];
  const headers: Buffer[] = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const bytes = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(bytes.length, 26);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0x0800, 8);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(data.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(bytes.length, 28);
    header.writeUInt32LE(offset, 42);
    locals.push(local, bytes, data);
    headers.push(header, bytes);
    offset += local.length + bytes.length + data.length;
  }
  const directory = Buffer.concat(headers);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

async function call(page: Page, name: string, args: Record<string, unknown>) {
  const result = await callTool(page, name, args, 'auto');
  if (result.isError) throw new Error(`${name} failed: ${result.text}`);
  return result.data;
}

/** The open photo's project file, as Export › Project makes it. */
async function projectNow(page: Page): Promise<Entry[]> {
  const result = await callTool(
    page,
    'export',
    { photoId: null, saveFor: 'original', format: 'project' },
    'ask',
  );
  const [file] = result.content as unknown as {
    resource?: { blob: string };
  }[];
  return readStored(Buffer.from(file.resource?.blob ?? '', 'base64'));
}

const manifestOf = (entries: Entry[]) =>
  JSON.parse(
    entries.find((entry) => entry.name === 'project.json')?.data.toString() ??
      '{}',
  ) as Record<string, unknown>;

export type Moment = {
  label: string;
  tool?: string;
  say?: string;
  /** What is done to the photo for this moment, as an agent does it. */
  act: (page: Page) => Promise<unknown>;
};

/**
 * A sample's project file: a photo, the moments done to it one by one,
 * each moment keeping the document as it stood after it.
 */
async function makeSample(
  page: Page,
  {
    by,
    asked,
    moments,
  }: { by: 'ai' | 'hand'; asked?: string; moments: Moment[] },
): Promise<Buffer> {
  const file = photo('beach.png', 480, 320);
  await call(page, 'open_image', {
    name: file.name,
    mimeType: file.mimeType,
    data: file.buffer.toString('base64'),
    photoId: null,
  });
  const steps: Record<string, unknown>[] = [];
  let last: Entry[] = [];
  for (const { act, label, tool, say } of moments) {
    await act(page);
    last = await projectNow(page);
    steps.push({
      label,
      ...(tool ? { tool } : {}),
      ...(say ? { say } : {}),
      document: manifestOf(last).document,
    });
  }
  await call(page, 'close_photo', { photoId: null });
  const manifest = {
    ...manifestOf(last),
    making: { by, ...(asked ? { asked } : {}), steps },
  };
  return storedZip(
    last.map((entry) =>
      entry.name === 'project.json'
        ? { name: entry.name, data: Buffer.from(JSON.stringify(manifest)) }
        : entry,
    ),
  );
}

const text = (words: string, y: number) => (page: Page) =>
  call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:text',
    values: {
      text: words,
      position: 'free',
      placement: { x: 0.1, y, width: 0.8, height: 0.15, rotation: 0 },
    },
    layerId: null,
  });

export const AI_ASKED = 'Make it a poster for the beach party';

/**
 * Two samples: one an AI made from a request (four steps, one of them only
 * looking), one made by hand with a crop.
 */
export async function buildSamples(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL });
  // As the tests' own pages: no CDN, no samples.
  await context.route(
    'https://cdn.jsdelivr.net/gh/toollyst/assets@*/**',
    (route) =>
      route.request().url().endsWith('/samples.json')
        ? route.fulfill({ json: { samples: [] } })
        : route.fulfill({ contentType: 'image/png', body: makePng(240, 180) }),
  );
  const page = await context.newPage();
  await page.goto('/');
  await page.waitForFunction(() => '__photoE2E' in window);
  const ai = await makeSample(page, {
    by: 'ai',
    asked: AI_ASKED,
    moments: [
      {
        label: 'Black and white',
        tool: 'add_tool',
        say: 'First, a calmer black and white.',
        act: (page) =>
          call(page, 'add_tool', {
            photoId: null,
            toolId: 'black-and-white',
            values: null,
          }),
      },
      {
        label: 'The party’s name',
        tool: 'add_layer',
        say: 'Now the name of the party, big.',
        act: text('Beach party', 0.1),
      },
      {
        label: 'Checked the words',
        tool: 'check',
        say: 'Checked it: every word reads.',
        act: (page) => call(page, 'check', { photoId: null }),
      },
      {
        label: 'The date',
        tool: 'add_layer',
        say: 'And the date, under the name.',
        act: text('Saturday', 0.4),
      },
    ],
  });
  const hand = await makeSample(page, {
    by: 'hand',
    moments: [
      {
        label: 'Crop',
        act: (page) =>
          call(page, 'add_tool', {
            photoId: null,
            toolId: 'crop-image',
            values: {
              area: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
            },
          }),
      },
      { label: 'Caption', act: text('Summer', 0.7) },
    ],
  });
  await context.close();
  return { ai, hand };
}

export type ServedSample = {
  id: string;
  name: string;
  made: 'ai' | 'hand';
  file: Buffer;
  aspect?: number;
};

/** Serves samples where the app reads them; before the page loads. */
export async function serveSamples(page: Page, samples: ServedSample[]) {
  await page.route('**/photo/samples/samples.json', (route) =>
    route.fulfill({
      json: {
        samples: samples.map(({ id, name, made, aspect = 1.5 }) => ({
          id,
          name,
          made,
          aspect,
          file: `${id}.toollyst`,
          thumbnail: `${id}.png`,
        })),
      },
    }),
  );
  await page.route('**/photo/samples/*.toollyst', (route) => {
    const id = route
      .request()
      .url()
      .split('/')
      .pop()
      ?.replace(/\.toollyst$/, '');
    const sample = samples.find((each) => each.id === id);
    return sample
      ? route.fulfill({ contentType: 'application/zip', body: sample.file })
      : route.fulfill({ status: 404, body: '' });
  });
}
