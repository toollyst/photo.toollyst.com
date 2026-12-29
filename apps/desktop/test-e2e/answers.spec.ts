import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

import type { JsonObject } from '@photo/director-mcp';
import { connectHttp } from '@photo/director-mcp-http/testing';
import { keptItem } from '@photo/engine/testing';
import type { ElectronApplication, Page } from '@playwright/test';

import {
  answerDialogs,
  connectClaudeCode,
  expect,
  leaveConnect,
  openPhotos,
  photoName,
  quit,
  solidPhoto,
  tempFolder,
  test,
} from './fixtures';

/*
 * What the models made for a photo stays with its work in the app's folder,
 * and in the project file the person saves (S-36): the app quit and started
 * again runs none of them, on another computer without them neither, and
 * the picture is the same. A large answer (a photo with twice the pixels)
 * is written and read without holding the window, and without holding up
 * what the person changes meanwhile.
 */

/**
 * ONNX Runtime Web stood in for with the subject models (the subject is
 * what is red) and the upscale model for any device (each pixel a block,
 * with so much grain that nothing of it packs smaller), each run told by a
 * request beside the runtime's own file.
 */
const RUNTIME = `
export const env = { wasm: {} };
export class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
}
const told = (name) => fetch(new URL('./ran-' + name, import.meta.url)).catch(() => {});
const subject = ({ input }) => {
  const [, , h, w] = input.dims;
  const count = h * w;
  const data = new Float32Array(count);
  for (let i = 0; i < count; i++) data[i] = (input.data[i] - input.data[count + i]) * 9 - 3;
  return { mask: { data, dims: [1, 1, h, w] } };
};
let seed = 1;
const upscale = ({ input }) => {
  const [, , h, w] = input.dims;
  const plane = h * 4 * w * 4;
  const data = new Float32Array(3 * plane);
  for (let c = 0, i = 0; c < 3; c++) {
    for (let y = 0; y < h * 4; y++) {
      const row = c * h * w + (y >> 2) * w;
      for (let x = 0; x < w * 4; x++, i++) {
        seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
        data[i] = input.data[row + (x >> 2)] * 0.2 + (seed >> 8) / 0x7fffff * 0.8;
      }
    }
  }
  return { output: { data, dims: [1, 3, h * 4, w * 4] } };
};
const MODELS = {
  'birefnet-lite-1024-f16-1': ['subject', 'mask', subject],
  'u2netp-320-1': ['subject', 'mask', subject],
  'realesr-general-x4v3-1': ['upscale', 'output', upscale],
};
export const InferenceSession = {
  async create(model) {
    const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
    const found = MODELS[id];
    if (!found) throw new Error('no model');
    const [name, output, run] = found;
    return {
      inputNames: ['input'],
      outputNames: [output],
      run: async (feeds) => {
        await told(name);
        return run(feeds);
      },
    };
  },
};`;

/** Each model as a past download left it on this device: zeros its size, its id first. */
function keepModels(dataFolder: string) {
  for (const { path, bytes, model } of ['cutout', 'upscale'].flatMap(
    keptItem,
  )) {
    const file = join(dataFolder, 'files', ...path);
    mkdirSync(dirname(file), { recursive: true });
    const data = Buffer.alloc(bytes);
    data.write(model);
    writeFileSync(file, data);
  }
}

/** Stands the runtime in; what ran, and what was asked of the network at all. */
async function standIn(app: ElectronApplication) {
  const ran: string[] = [];
  const asked: string[] = [];
  await app
    .context()
    .route('https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**', (route) => {
      const url = route.request().url();
      const [, name] = /\/ran-(\w+)$/.exec(url) ?? [];
      if (name) ran.push(name);
      else asked.push(url);
      return route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: name ? '' : RUNTIME,
      });
    });
  await app.context().route('https://huggingface.co/**', (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  return { ran, asked };
}

const idle = (page: Page, timeout = 60_000) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout });

/** An agent that makes changes, as Claude Code. */
async function agentOn(page: Page) {
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  await leaveConnect(page);
  const agent = await connectHttp(url, token);
  const call = async (name: string, args: JsonObject) => {
    const { isError, structuredContent, content } = await agent.callTool(
      name,
      args,
    );
    if (isError) throw new Error(`${name}: ${JSON.stringify(content)}`);
    return { data: structuredContent as JsonObject, content };
  };
  return {
    call,
    add: (toolId: string, values: JsonObject) =>
      call('add_layer', { photoId: null, toolId, values, layerId: null }),
    /** The finished file of the photo that shows. */
    file: async () => {
      const { content } = await call('export', {
        photoId: null,
        saveFor: 'original',
        format: null,
      });
      const [file] = content as { resource?: { blob: string } }[];
      return file.resource?.blob ?? '';
    },
    close: () => agent.close(),
  };
}

type Kept = { path: string; size: number };

/** The kept work of the photo by that name: its folder, and its answers there. */
function workOf(dataFolder: string, name: string) {
  const works = join(dataFolder, 'files', 'works');
  const read = (path: string) => {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return '';
    }
  };
  const list = (path: string) => {
    try {
      return readdirSync(path);
    } catch {
      return [];
    }
  };
  for (const id of list(works)) {
    const folder = join(works, id);
    const record = JSON.parse(read(join(folder, 'work.json')) || '{}');
    if (record.name !== name) continue;
    const answers = list(join(folder, 'answers')).map((key): Kept => {
      const path = join(folder, 'answers', key);
      try {
        return { path, size: statSync(path).size };
      } catch {
        return { path, size: 0 };
      }
    });
    return {
      folder,
      record,
      answers,
      read: (file: string) => read(join(folder, file)),
    };
  }
  return null;
}

async function openFromRecent(page: Page, name: string) {
  await page
    .getByRole('list', { name: 'Recent' })
    .getByRole('button', { name: new RegExp(`^${name.replace('.', '\\.')}`) })
    .click();
  await expect(photoName(page)).toHaveText(name);
}

const RED: [number, number, number] = [190, 50, 40];

test('the app started again, and another computer with the project file, run no model for what was made', async ({
  launch,
  dataFolder,
}) => {
  test.setTimeout(120_000);
  keepModels(dataFolder);
  const first = await launch();
  const { ran } = await standIn(first.app);
  await openPhotos(first.page, [solidPhoto('red.png', 600, 400, RED)]);
  const agent = await agentOn(first.page);
  await agent.add('layer:upscale', { factor: '2' });
  await agent.add('layer:adjust', { exposure: 12, mask: 'subject' });
  await idle(first.page);
  expect(ran).toContain('upscale');
  expect(ran).toContain('subject');
  const before = await agent.file();
  await expect
    .poll(() =>
      workOf(dataFolder, 'red.png')?.answers.map(({ size }) => !!size),
    )
    .toEqual([true, true]);
  // The project file, where the person says.
  const project = join(tempFolder('photo-project-'), 'red.toollyst');
  await answerDialogs(first.app, { open: null, save: project });
  await first.page.getByRole('button', { name: 'Export' }).click();
  const panel = first.page.getByRole('dialog');
  await panel.getByRole('radio', { name: /^Project/ }).click();
  await panel.getByRole('button', { name: 'Save…' }).click();
  await expect
    .poll(() => {
      try {
        return statSync(project).size;
      } catch {
        return 0;
      }
    })
    .toBeGreaterThan(1000);
  await agent.close();
  await quit(first.app);

  const second = await launch();
  const again = await standIn(second.app);
  await openFromRecent(second.page, 'red.png');
  await idle(second.page);
  const other = await agentOn(second.page);
  expect(await other.file()).toBe(before);
  expect(again).toEqual({ ran: [], asked: [] });
  await other.close();
  await quit(second.app);

  // Another computer: nothing of this one's, no model among it.
  const third = await launch({
    dataFolder: tempFolder('photo-desktop-other-'),
    files: [project],
  });
  const elsewhere = await standIn(third.app);
  await expect(photoName(third.page)).toHaveText('red.png');
  await idle(third.page);
  const last = await agentOn(third.page);
  expect(await last.file()).toBe(before);
  expect(elsewhere).toEqual({ ran: [], asked: [] });
  await last.close();
});

/** Saves the photo shown as a project at `path`, by Export; done once the app says so. */
async function saveProjectAt(
  app: ElectronApplication,
  page: Page,
  path: string,
) {
  await answerDialogs(app, { open: null, save: path });
  await page.getByRole('button', { name: 'Export' }).click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('radio', { name: /^Project/ }).click();
  await panel.getByRole('button', { name: 'Save…' }).click();
  const saved = page
    .locator('[data-slot="toast"]')
    .filter({ hasText: 'Project saved' });
  await expect(saved).toBeVisible({ timeout: 30_000 });
  await expect(saved).toHaveCount(0, { timeout: 20_000 });
}

/** The photos on the app by name, as an agent is told them. */
async function idsOf(agent: Awaited<ReturnType<typeof agentOn>>) {
  const { data } = await agent.call('list_photos', {});
  const photos = data.photos as { photoId: string; name: string }[];
  return Object.fromEntries(photos.map(({ name, photoId }) => [name, photoId]));
}

/** The id of the photo's one layer of a kind. */
async function layerOf(
  agent: Awaited<ReturnType<typeof agentOn>>,
  toolId: string,
): Promise<string> {
  const { data } = await agent.call('get_photo', { photoId: null });
  const found: string[] = [];
  const look = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    const { stepId, id, toolId: kind } = value as Record<string, unknown>;
    if (kind === toolId) found.push(String(stepId ?? id));
    Object.values(value).forEach(look);
  };
  look(data);
  if (found.length !== 1) throw new Error(JSON.stringify(data));
  return found[0];
}

/** Until what was changed is written: the work's document says so. */
const isKept = (dataFolder: string, name: string, has: string) =>
  expect
    .poll(() => workOf(dataFolder, name)?.read('document.json') ?? '', {
      timeout: 20_000,
    })
    .toContain(has);

for (const by of ['the system', 'the page’s picker'] as const) {
  test(`a project opened by ${by} and saved over itself: all that came from it opens as it was, with no model`, async ({
    launch,
    dataFolder,
  }) => {
    test.setTimeout(240_000);
    const project = join(tempFolder('photo-project-'), 'red.toollyst');
    const here = tempFolder('photo-desktop-made-');
    keepModels(here);
    const first = await launch({ dataFolder: here });
    await standIn(first.app);
    // A photo on it, itself with a layer; a thing cut out; pixels the app made.
    await openPhotos(first.page, [
      solidPhoto('logo.png', 90, 60, [30, 60, 200]),
      solidPhoto('red.png', 600, 400, RED),
    ]);
    const made = await agentOn(first.page);
    const ids = await idsOf(made);
    await made.call('add_layer', {
      photoId: ids['logo.png'],
      toolId: 'layer:adjust',
      values: { exposure: 20 },
      layerId: null,
    });
    await made.add('layer:image', {
      photos: [ids['logo.png']],
      placement: { x: 25, y: 70, width: 30, height: 30, rotation: 0 },
    });
    await made.add('layer:adjust', { exposure: 12, mask: 'subject' });
    await made.add('layer:shape', { fill: '#208040' });
    await made.call('layer', {
      photoId: null,
      action: 'rasterize',
      id: await layerOf(made, 'layer:shape'),
    });
    await idle(first.page);
    await saveProjectAt(first.app, first.page, project);
    await made.close();
    await quit(first.app);

    // Another computer, without the models.
    const second = await launch(
      by === 'the system' ? { files: [project] } : {},
    );
    const run = await standIn(second.app);
    if (by !== 'the system') {
      const [chooser] = await Promise.all([
        second.page.waitForEvent('filechooser'),
        second.page.getByRole('button', { name: /^Open a photo/ }).click(),
      ]);
      await chooser.setFiles(project);
    }
    await expect(photoName(second.page)).toHaveText('red.png');
    await idle(second.page);
    const agent = await agentOn(second.page);
    // A copy draws the same pixels, and goes on when the photo drops them.
    const opened = await idsOf(agent);
    await agent.call('duplicate_photo', { photoId: opened['red.png'] });
    const copy = await agent.file();
    await agent.call('show', { what: 'photo', photoId: opened['red.png'] });
    const pixels = await layerOf(agent, 'layer:bitmap');
    await agent.call('remove', { photoId: null, id: pixels });
    await agent.add('layer:adjust', { contrast: 7 });
    await idle(second.page);
    await saveProjectAt(second.app, second.page, project);
    // Still at hand: changed on, and saved there once more.
    await agent.add('layer:adjust', { contrast: 9 });
    await idle(second.page);
    await saveProjectAt(second.app, second.page, project);
    const before = await agent.file();
    await isKept(dataFolder, 'red.png', '"contrast":9');
    expect(run).toEqual({ ran: [], asked: [] });
    await agent.close();
    await quit(second.app);

    const third = await launch();
    const again = await standIn(third.app);
    await openFromRecent(third.page, 'red.png');
    await idle(third.page);
    await expect(third.page.locator('[data-slot="toast"]')).toHaveCount(0);
    const last = await agentOn(third.page);
    expect(await last.file()).toBe(before);
    // The photo on it is one of the file's, not the file's own.
    const home = third.page.getByRole('button', { name: 'Toollyst Photo' });
    await home.click();
    await openFromRecent(third.page, 'logo.png');
    await idle(third.page);
    const { data: logo } = await last.call('get_photo', { photoId: null });
    expect(logo).toMatchObject({ width: 90, height: 60 });
    await home.click();
    await openFromRecent(third.page, 'red copy.png');
    await idle(third.page);
    expect(await last.file()).toBe(copy);
    expect(again).toEqual({ ran: [], asked: [] });
    await last.close();
  });
}

/** Tasks of the window of more than 50 ms (what a browser calls long), as `at` (ms since 1970) and `ms`. */
type Long = { at: number; ms: number };

/** From now on, notes the window's long tasks: read with `longIn`. */
const watchTasks = (page: Page) =>
  page.evaluate(() => {
    const long: { at: number; ms: number }[] = [];
    (window as unknown as { __long: typeof long }).__long = long;
    new PerformanceObserver((list) => {
      for (const { startTime, duration } of list.getEntries()) {
        long.push({ at: performance.timeOrigin + startTime, ms: duration });
      }
    }).observe({ type: 'longtask' });
  });

/** Those that were on between the two times, in ms, in turn. */
async function longIn(page: Page, from: number, to: number) {
  const long = await page.evaluate(
    () => (window as unknown as { __long: Long[] }).__long,
  );
  return long
    .filter(({ at, ms }) => at < to && at + ms > from)
    .map(({ ms }) => Math.round(ms));
}

/** Waits for `there`, looking every few milliseconds; when it was. */
async function when(there: () => boolean, most = 60_000): Promise<number> {
  const from = Date.now();
  while (!there()) {
    if (Date.now() - from > most) throw new Error('It never came.');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return Date.now();
}

/*
 * A photo with twice the pixels, all grain: its answer packs to nearly its
 * RGB. PHOTO_DESKTOP_SPEED=1 makes it 27 MP and about 75 MB, and holds it to
 * the plan's words on a machine doing nothing else: no more tasks of over
 * 50 ms in the window than there are without an answer, and a change
 * saved at most a second later than when none is being written.
 */
test('a large answer is written and read without holding the window, or what is changed meanwhile', async ({
  launch,
  dataFolder,
}) => {
  test.setTimeout(300_000);
  const strict = process.env.PHOTO_DESKTOP_SPEED === '1';
  const [width, height] = strict ? [3200, 2100] : [1200, 800];
  const least = width * height * 4 * 2;
  keepModels(dataFolder);
  const first = await launch();
  await standIn(first.app);
  await openPhotos(first.page, [solidPhoto('large.png', width, height, RED)]);
  const agent = await agentOn(first.page);
  await agent.add('layer:upscale', { factor: '2' });
  const { data } = await agent.add('layer:adjust', { exposure: 1 });
  const work = () => workOf(dataFolder, 'large.png');
  await watchTasks(first.page);
  /** Changes the exposure: how long it took to be on the disk, and the window's long tasks meanwhile. */
  const savedIn = async (exposure: number) => {
    const from = Date.now();
    void agent.call('set_values', {
      photoId: null,
      stepId: data.stepId,
      values: { exposure },
      props: null,
    });
    const to = await when(() =>
      (work()?.read('document.json') ?? '').includes(`"exposure":${exposure}`),
    );
    return { ms: to - from, long: await longIn(first.page, from, to) };
  };
  // Named once the settings are kept; its file comes after.
  const named = await when(
    () => !!work()?.record.answers?.files?.length,
    150_000,
  );
  const whileWriting = await savedIn(2);
  const written = await when(() =>
    (work()?.answers ?? []).some(({ size }) => size > least),
  );
  const longWriting = await longIn(first.page, named, written);
  const [{ size, path }] = work()?.answers ?? [];
  await idle(first.page);
  const after = [await savedIn(3), await savedIn(4), await savedIn(5)];
  await agent.close();
  await quit(first.app);

  /** The work opened by the app started again: how long till all of it is drawn, and the long tasks. */
  const openedIn = async () => {
    const { app, page } = await launch();
    const { ran } = await standIn(app);
    await expect(page.getByRole('list', { name: 'Recent' })).toBeVisible();
    await watchTasks(page);
    const from = Date.now();
    await openFromRecent(page, 'large.png');
    await idle(page, 120_000);
    const to = Date.now();
    const long = await longIn(page, from, to);
    await quit(app);
    return { ms: to - from, long, ran: ran.length };
  };
  const opened = await openedIn();
  expect(opened.ran).toBe(0);
  expect(statSync(path).size).toBe(size);
  // The same with none to read, for what the window does either way.
  rmSync(path);
  const without = await openedIn();
  expect(without.ran).toBeGreaterThan(0);

  const figures = {
    megabytes: Math.round(size / 1e5) / 10,
    writtenIn: written - named,
    longWriting,
    savedWhileWriting: whileWriting,
    savedAfter: after,
    opened,
    openedWithout: without,
  };
  console.log(JSON.stringify(figures));
  // As many as without it when nothing else runs here; else only that nothing held it for a second.
  const heldMore = (long: number[], usual: number[]) =>
    strict
      ? long.length > usual.length
      : Math.max(0, ...long) > Math.max(0, ...usual) + 1000;
  const [usualSaving] = after
    .map(({ long }) => long)
    .sort((a, b) => b.length - a.length);
  expect(heldMore(longWriting, usualSaving)).toBe(false);
  expect(heldMore(opened.long, without.long)).toBe(false);
  expect(
    whileWriting.ms - Math.max(...after.map(({ ms }) => ms)),
  ).toBeLessThanOrEqual(strict ? 1000 : 15_000);
});
