import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  openWithPicker,
  proposal,
  solidPhoto,
  test,
  ui,
} from './fixtures';

/*
 * An agent sends one script (`run`) instead of many calls. The script runs
 * in a worker of its own without network; each call it makes is an
 * ordinary call of the agent: proposed or applied as its mode allows.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('red.png', 80, 60, [200, 40, 40])]);
});

const run = (
  page: Page,
  code: string,
  mode: 'ask' | 'propose' | 'auto' = 'propose',
  timeoutSeconds: number | null = null,
) => callTool(page, 'run', { code, timeoutSeconds }, mode);

/** Three words, each on a layer of its own. */
const POSTER = `
  const made = [];
  for (const text of ['Sale', '50% off', 'Today only']) {
    const { layerId } = await photo.addLayer({ toolId: 'layer:text', values: { text } });
    made.push(layerId);
  }
  console.log('made', made.length);
  return { layers: made };
`;

const calls = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as {
        __photoE2E: { calls(): { tool: string; outcome: string }[] };
      }
    ).__photoE2E
      .calls()
      .map((call) => [call.tool, call.outcome]),
  );

test('one script proposes several layers, and Accept makes them one undo', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  const rows = stepsPanel.getByRole('listitem');
  const { bar, accept } = proposal(page);

  const done = await run(page, POSTER);
  expect(done.isError).toBeFalsy();
  expect(done.data).toMatchObject({ calls: 3, logs: ['made 3'] });
  expect((done.data.value as { layers: string[] }).layers).toHaveLength(3);
  expect(done.data.changed).toEqual(
    Array(3).fill(
      expect.objectContaining({ tool: 'add_layer', proposed: true }),
    ),
  );
  await expect(bar).toContainText('3 proposed changes');
  await expect(rows).toHaveCount(1);
  // Every call the script made is recorded as the agent's own.
  expect(await calls(page)).toEqual([
    ['add_layer', 'ok'],
    ['add_layer', 'ok'],
    ['add_layer', 'ok'],
    ['run', 'ok'],
  ]);

  await accept.click();
  await expect(bar).toBeHidden();
  await expect.poll(() => rows.count()).toBeGreaterThan(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows).toHaveCount(1);
});

test('for an agent that changes photos directly, one script is one undo', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  const rows = stepsPanel.getByRole('listitem');
  const done = await run(page, POSTER, 'auto');
  expect(done.data.changed).toEqual(
    Array(3).fill(expect.objectContaining({ proposed: false })),
  );
  await expect(proposal(page).bar).toBeHidden();
  await expect.poll(() => rows.count()).toBeGreaterThan(1);
  const undone = await callTool(
    page,
    'undo',
    { photoId: null, redo: false },
    'auto',
  );
  expect(undone.data).toMatchObject({ changed: true });
  await expect(rows).toHaveCount(1);
});

test('an agent that may only look runs a script that reads, and is refused a change', async ({
  page,
}) => {
  const done = await run(
    page,
    `
      const { photos } = await photo.listPhotos();
      try {
        await photo.addTool({ toolId: 'invert-colors' });
      } catch (error) {
        return { name: photos[0].name, refused: error.message };
      }
    `,
    'ask',
  );
  expect(done.data.value).toEqual({
    name: 'red.png',
    refused: expect.stringContaining('Not allowed'),
  });
  await expect(proposal(page).bar).toBeHidden();
});

test('a script that runs too long is stopped, and the editor goes on', async ({
  page,
}) => {
  const stopped = await run(page, 'while (true) {}', 'propose', 1);
  expect(stopped.isError).toBe(true);
  expect(stopped.data.error).toContain('Stopped after 1 s');
  const next = await run(
    page,
    'return (await photo.listPhotos()).photos.length;',
  );
  expect(next.data.value).toBe(1);
});

test('a script has no network, and cannot make code to get some', async ({
  page,
}) => {
  const seen = await run(
    page,
    `
      const kinds = {};
      for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource',
        'importScripts', 'indexedDB', 'caches', 'Worker', 'navigator']) {
        // On the global, and on its prototypes where a worker keeps its own.
        let kept = 'undefined';
        for (let o = globalThis; o; o = Object.getPrototypeOf(o)) {
          const found = Object.getOwnPropertyDescriptor(o, name);
          if (found && (found.value !== undefined || found.get)) kept = 'kept';
        }
        kinds[name] = typeof globalThis[name] + kept;
      }
      const refused = [];
      for (const make of [
        () => (function () {}).constructor('return 1'),
        () => (async () => {}).constructor('return 1'),
        () => setTimeout('1'),
      ]) {
        try { make(); } catch (error) { refused.push(error.message); }
      }
      return { kinds, refused };
    `,
  );
  expect(seen.isError).toBeFalsy();
  const { kinds, refused } = seen.data.value as {
    kinds: Record<string, string>;
    refused: string[];
  };
  expect(Object.values(kinds)).toEqual(Array(9).fill('undefinedundefined'));
  expect(refused).toEqual(
    Array(3).fill('Scripts cannot make code from strings.'),
  );

  const imported = await run(
    page,
    `return await import('https://example.com/x.js');`,
  );
  expect(imported.isError).toBe(true);
  expect(imported.data.error).toContain('cannot import');
});

test('an agent sees a few tools, and finds and does the rest with help and run', async ({
  page,
}) => {
  const listed = await page.evaluate(async () =>
    (
      await (
        window as unknown as {
          __photoE2E: { listTools(): Promise<{ name: string }[]> };
        }
      ).__photoE2E.listTools()
    ).map((tool) => tool.name),
  );
  expect(listed).toEqual([
    'list_photos',
    'get_photo',
    'render_photo',
    'export',
    'check',
    'run',
    'help',
  ]);
  const index = await callTool(page, 'help', { topic: null }, 'ask');
  expect(index.text).toContain(
    'addLayer({ photoId?, toolId, values?, layerId? })',
  );
  const fields = await callTool(page, 'help', { topic: 'blur-image' }, 'ask');
  expect(fields.text).toContain('radius?: number');

  const { stepsPanel } = ui(page);
  const rows = stepsPanel.getByRole('listitem');
  const { bar, accept } = proposal(page);
  const done = await run(
    page,
    `
      const blur = await photo.addTool({ toolId: 'blur-image', values: { radius: 3 } });
      await photo.setValues({ stepId: blur.stepId, props: { 'blur.opacity': 60 } });
      await photo.addLayer({
        toolId: 'layer:paint',
        values: { strokes: [{ points: [0.1, 0.5, 0.9, 0.5], size: 4, erase: false, color: '#00ff00', soft: null }] },
      });
      return (await photo.getPhoto({ detail: 'layers' })).layers.length;
    `,
  );
  expect(done.isError).toBeFalsy();
  expect(done.data.value).toBe(2);
  await expect(bar).toContainText('3 proposed changes');
  await accept.click();
  await expect(bar).toBeHidden();
  await expect.poll(() => rows.count()).toBeGreaterThan(2);
});
