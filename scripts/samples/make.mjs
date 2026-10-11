// Makes Home's samples (specs.mjs) with the app's own tools and writes them
// to the assets checkout, ready for `pnpm assets:publish`:
//
//   pnpm samples:make                  # every sample
//   pnpm samples:make spring-menu      # some, by id
//   … --frames=<folder>                # also each moment's picture there,
//                                      # to read the story while writing it
//
// Free: the photos come from Unsplash (or the project made last time; a
// sample with `canvas` starts from a blank one instead), and
// each moment runs as the agent's `run` tool on a test build of the site (its
// `window.__photoE2E`), with no model and no network but the photos and our
// CDN. Writes, in
// <assets>/photo/samples: <id>.toollyst (the project with how it was made),
// <id>.webp (its result, 720 px), samples.json (in specs order, keeping
// entries not remade), and the credits in <assets>/CREDITS.md.

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { join } from 'node:path';

import { SAMPLES } from './specs.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const WEB = join(ROOT, 'apps', 'web');
const ASSETS = join(ROOT, '..', 'assets');
const FOLDER = join(ASSETS, 'photo', 'samples');
const THUMB = 720;

const { chromium } = createRequire(join(WEB, 'package.json'))(
  '@playwright/test',
);

const args = process.argv.slice(2);
const FRAMES = args
  .find((arg) => arg.startsWith('--frames='))
  ?.slice('--frames='.length);
const only = args.filter((arg) => !arg.startsWith('--'));
const chosen = only.length
  ? SAMPLES.filter((sample) => only.includes(sample.id))
  : SAMPLES;
if (only.length && chosen.length !== only.length) {
  throw new Error(`No sample called ${only.join(', ')}.`);
}

// --- Project files: ZIPs of stored files, as the editor writes them.

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function readStored(zip) {
  const entries = [];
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

function storedZip(entries) {
  const locals = [];
  const headers = [];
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

const manifestOf = (entries) =>
  JSON.parse(
    entries.find((entry) => entry.name === 'project.json').data.toString(),
  );

// --- The test build, served on a free port.

async function freePort() {
  return new Promise((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function serve() {
  if (!existsSync(join(WEB, 'out', 'index.html'))) {
    throw new Error('Build the site first (pnpm samples:make does).');
  }
  const port = await freePort();
  const server = spawn('node', [join(WEB, 'test-e2e', 'serve.mjs')], {
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
  for (let tries = 0; tries < 50; tries++) {
    const up = await fetch(`http://localhost:${port}/`).then(
      (response) => response.ok,
      () => false,
    );
    if (up) return { url: `http://localhost:${port}/`, server };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  server.kill();
  throw new Error('The test build did not start.');
}

// --- One sample.

async function photoOf(sample) {
  // The same pinned photo, kept in the project made last time.
  const kept = join(FOLDER, `${sample.id}.toollyst`);
  if (existsSync(kept)) {
    const source = readStored(readFileSync(kept)).find(({ name }) =>
      name.startsWith('source.'),
    );
    if (source) return Buffer.from(source.data);
  }
  const { unsplash, image, width } = sample.photo;
  // The pinned image address first: the download page is rate-limited.
  const response = await fetch(
    image
      ? `${image}?w=${width}&q=80&fm=jpg`
      : `https://unsplash.com/photos/${unsplash}/download?w=${width}&q=80`,
  );
  if (!response.ok) throw new Error(`Unsplash ${unsplash}: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** The tool a moment calls, as the replay names it: its first that isn't a read. */
function toolOf(code) {
  const method = [...code.matchAll(/photo\.(\w+)\(/g)]
    .map(([, name]) => name)
    .find((name) => !/^(get|list)[A-Z]/.test(name));
  return method
    ? method.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
    : 'run';
}

async function make(page, sample) {
  const call = async (name, args, mode = 'auto') => {
    const result = await page.evaluate(
      ([n, a, m]) => window.__photoE2E.callTool(n, a, m),
      [name, args, mode],
    );
    const text = result.content
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join('');
    if (result.isError) throw new Error(`${sample.id}, ${name}: ${text}`);
    return result;
  };
  const projectNow = async () => {
    const result = await call(
      'export',
      { photoId: null, saveFor: 'original', format: 'project' },
      'ask',
    );
    return readStored(Buffer.from(result.content[0].resource.blob, 'base64'));
  };

  if (sample.canvas) {
    // Drawn from nothing: a blank canvas, as New canvas makes it.
    await call('new_canvas', { ...sample.canvas, name: sample.name });
  } else {
    await call('open_image', {
      name: sample.photoName,
      mimeType: 'image/jpeg',
      data: (await photoOf(sample)).toString('base64'),
      photoId: null,
    });
  }
  const ai = sample.made === 'ai';
  const steps = [];
  let last = [];
  // What earlier moments returned (ids, mostly), as an agent remembers them.
  let memo = {};
  for (const moment of sample.moments) {
    const result = await call('run', {
      code: `const memo = ${JSON.stringify(memo)};\n${moment.code}`,
      timeoutSeconds: 90,
      ...(ai
        ? { say: moment.say, asked: sample.asked, steps: [moment.label] }
        : {}),
    });
    const value = result.structuredContent?.value;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      memo = { ...memo, ...value };
    }
    if (FRAMES) {
      console.log(`  ${moment.label}: ${JSON.stringify(value)}`);
      const shot = await call(
        'render_photo',
        { photoId: null, longestSide: 480, region: null },
        'ask',
      );
      const image = shot.content.find((part) => part.type === 'image');
      writeFileSync(
        join(
          FRAMES,
          `${sample.id}-${steps.length + 1}.${image.mimeType.split('/')[1]}`,
        ),
        Buffer.from(image.data, 'base64'),
      );
    }
    last = await projectNow();
    steps.push({
      label: moment.label,
      ...(ai ? { tool: toolOf(moment.code), say: moment.say } : {}),
      document: manifestOf(last).document,
    });
  }
  const manifest = {
    ...manifestOf(last),
    name: sample.name,
    making: {
      by: sample.made,
      ...(ai && sample.asked ? { asked: sample.asked } : {}),
      steps,
    },
  };
  writeFileSync(
    join(FOLDER, `${sample.id}.toollyst`),
    storedZip(
      last.map((entry) =>
        entry.name === 'project.json'
          ? { name: entry.name, data: Buffer.from(JSON.stringify(manifest)) }
          : entry,
      ),
    ),
  );

  // Its picture for Home: the result as WebP.
  const shot = await call(
    'render_photo',
    { photoId: null, longestSide: THUMB * 1.5, region: null },
    'ask',
  );
  const image = shot.content.find((part) => part.type === 'image');
  const thumb = await page.evaluate(
    async ([data, type, longest]) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const scale = longest / Math.max(bitmap.width, bitmap.height);
      const canvas = new OffscreenCanvas(
        Math.round(bitmap.width * scale),
        Math.round(bitmap.height * scale),
      );
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await canvas.convertToBlob({
        type: 'image/webp',
        quality: 0.86,
      });
      let text = '';
      for (const byte of new Uint8Array(await blob.arrayBuffer())) {
        text += String.fromCharCode(byte);
      }
      return { data: btoa(text), width: canvas.width, height: canvas.height };
    },
    [image.data, image.mimeType, THUMB],
  );
  writeFileSync(
    join(FOLDER, `${sample.id}.webp`),
    Buffer.from(thumb.data, 'base64'),
  );
  await call('close_photo', { photoId: null });
  return {
    id: sample.id,
    name: sample.name,
    made: sample.made,
    file: `${sample.id}.toollyst`,
    thumbnail: `${sample.id}.webp`,
    aspect: Math.round((thumb.width / thumb.height) * 1000) / 1000,
  };
}

// --- The list and the credits.

function writeList(made) {
  const path = join(FOLDER, 'samples.json');
  let kept = [];
  try {
    kept = JSON.parse(readFileSync(path, 'utf8')).samples ?? [];
  } catch {}
  const samples = SAMPLES.flatMap(
    ({ id }) =>
      made.find((entry) => entry.id === id) ??
      kept.find((entry) => entry.id === id) ??
      [],
  );
  writeFileSync(path, `${JSON.stringify({ samples }, null, 2)}\n`);
}

const CREDITS_START = '<!-- samples:start -->';
const CREDITS_END = '<!-- samples:end -->';

function writeCredits() {
  const path = join(ASSETS, 'CREDITS.md');
  const lines = SAMPLES.map(
    ({ id, made, photo }) =>
      `- \`${id}\` (${made === 'ai' ? 'AI' : 'hand'}): ${photo ? `photo by ${photo.by} on [Unsplash](https://unsplash.com/photos/${photo.unsplash})` : 'drawn on a blank canvas, no photo'}`,
  );
  const section = [
    CREDITS_START,
    '## Home samples',
    '',
    'Each `photo/samples/<id>.toollyst` is a project made in Toollyst Photo from an Unsplash photo (inside it as `source.jpg`), with how it was made; `<id>.webp` is its result. Those marked AI were made by Claude through the editor’s agent tools, the others by hand. Made again with `pnpm samples:make` in photo.toollyst.com.',
    '',
    ...lines,
    CREDITS_END,
  ].join('\n');
  const credits = readFileSync(path, 'utf8');
  const start = credits.indexOf(CREDITS_START);
  const end = credits.indexOf(CREDITS_END);
  writeFileSync(
    path,
    start >= 0 && end > start
      ? credits.slice(0, start) +
          section +
          credits.slice(end + CREDITS_END.length)
      : `${credits.trimEnd()}\n\n${section}\n`,
  );
}

const { url, server } = await serve();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.on('console', (message) => {
    if (message.type() === 'error') console.warn('  page:', message.text());
  });
  // Home's own samples stay out of it.
  await page.route(/\/photo\/samples\/samples\.json$/, (route) =>
    route.fulfill({ json: { samples: [] } }),
  );
  await page.goto(url);
  await page
    .waitForFunction(() => '__photoE2E' in window, null, { timeout: 15_000 })
    .catch(() => {
      throw new Error(
        'This build has no agent hook: build with NEXT_PUBLIC_E2E=true (pnpm samples:make does).',
      );
    });
  const made = [];
  for (const sample of chosen) {
    made.push(await make(page, sample));
    console.log(`made ${sample.id}`);
  }
  writeList(made);
  writeCredits();
  console.log(
    `\nWrote ${made.length} to ${FOLDER}. Publish: pnpm assets:publish`,
  );
} finally {
  await browser.close();
  server.kill();
}
