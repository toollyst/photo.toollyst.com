import { RUN_META } from '@photo/director-mcp';
import { BOARD_TOOL } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent as connect } from './connect';

const toolsOf = (document: { steps: { toolId: string }[] } | undefined) =>
  document?.steps.map((step) => step.toolId);

/** Three text layers, each on a layer of its own. */
const POSTER = `
  const made = [];
  for (const text of ['Sale', '50% off', 'Today only']) {
    const { layerId } = await photo.addLayer({ toolId: 'layer:text', values: { text } });
    made.push(layerId);
  }
  console.log('made', made.length);
  return { layers: made.length };
`;

describe('run', () => {
  test('without code gives the methods, one per tool', async () => {
    const { run } = await connect(createMemoryWindow(), 'ask');
    const { text, result } = await run(null);
    expect(result.isError).toBeFalsy();
    expect(text).toContain('addLayer*({ toolId, values?, layerId? })');
    expect(text).toContain('* also takes photoId?');
    expect(text).toContain('listPhotos()');
    expect(text).toContain('help({ topic? })');
    expect(text).toContain('photo.call(name, args)');
    expect(text).not.toContain(' run(');
    // A line a tool (tokens.test.ts keeps the same bound).
    expect(text.length).toBeLessThan(6_300);
  });

  test('proposes what a script adds, every call recorded as its own', async () => {
    const window = createMemoryWindow();
    const { run, records } = await connect(window, 'propose');
    const { data, result } = await run(POSTER);
    expect(result.isError).toBeFalsy();
    expect(data).toMatchObject({
      value: { layers: 3 },
      calls: 3,
      logs: ['made 3'],
    });
    expect(data.changed).toEqual([
      expect.objectContaining({
        tool: 'add_layer',
        photoId: 'beach.jpg',
        proposed: true,
      }),
      expect.objectContaining({ tool: 'add_layer', proposed: true }),
      expect.objectContaining({ tool: 'add_layer', proposed: true }),
    ]);
    expect(window.committed.get('beach.jpg')?.steps).toEqual([]);
    expect(toolsOf(window.drafts.get('beach.jpg'))).toEqual([
      BOARD_TOOL,
      'layer:text',
      BOARD_TOOL,
      'layer:text',
      BOARD_TOOL,
      'layer:text',
    ]);
    const runId = records[0]?.meta[RUN_META];
    expect(runId).toEqual(expect.any(String));
    expect(
      records.map(({ tool, outcome, meta }) => [tool, outcome, meta[RUN_META]]),
    ).toEqual([
      ['add_layer', 'ok', runId],
      ['add_layer', 'ok', runId],
      ['add_layer', 'ok', runId],
      ['run', 'ok', undefined],
    ]);
  });

  test('applies at once for a caller that may change photos directly', async () => {
    const window = createMemoryWindow();
    const { run } = await connect(window, 'auto');
    const { data } = await run(POSTER);
    expect(data.changed).toEqual(
      Array(3).fill(expect.objectContaining({ proposed: false })),
    );
    expect(window.drafts.size).toBe(0);
    expect(toolsOf(window.committed.get('beach.jpg'))).toHaveLength(6);
  });

  test('keeps to the caller’s scopes: a refused call throws in the script', async () => {
    const window = createMemoryWindow();
    const { run } = await connect(window, 'ask');
    const caught = await run(`
      const { photos } = await photo.listPhotos();
      try {
        await photo.addLayer({ toolId: 'layer:adjust' });
      } catch (error) {
        return { photos: photos.length, refused: error.message };
      }
    `);
    expect(caught.data).toMatchObject({
      value: { photos: 1, refused: expect.stringContaining('Not allowed') },
      calls: 2,
      failed: 1,
      changed: [],
    });
    const thrown = await run(
      `await photo.addLayer({ toolId: 'layer:adjust' });`,
    );
    expect(thrown.result.isError).toBe(true);
    expect(thrown.data.error).toContain('Not allowed');
    expect(window.taken).toEqual([]);
  });

  test('says what went wrong in a call, and what had changed before it', async () => {
    const window = createMemoryWindow();
    const { run } = await connect(window, 'propose');
    const { data, result } = await run(`
      await photo.addLayer({ toolId: 'layer:adjust', values: { brightness: 20 } });
      await photo.addLayer({ toolId: 'layer:adjust', values: { brightness: 500 } });
    `);
    expect(result.isError).toBe(true);
    expect(data.error).toContain('brightness');
    expect(data.changed).toEqual([
      expect.objectContaining({ tool: 'add_layer', did: expect.any(String) }),
    ]);
    const unknown = await run(`return await photo.call('nope', {});`);
    expect(unknown.data.error).toContain('no tool "nope"');
  });

  test('reads back what it changed, through the same calls', async () => {
    const window = createMemoryWindow();
    const { run } = await connect(window, 'propose');
    const { data } = await run(`
      const { stepId } = await photo.addLayer({ toolId: 'layer:adjust' });
      await photo.setValues({ stepId, values: { brightness: 30 } });
      const { layers, proposed } = await photo.getPhoto();
      return { layers: layers.length, proposed };
    `);
    expect(data.value).toEqual({ layers: 1, proposed: true });
  });

  test('takes the result that made a thing for its id', async () => {
    const window = createMemoryWindow();
    const { run } = await connect(window, 'auto');
    const { data, result } = await run(`
      const canvas = await photo.newCanvas({ width: 200, height: 100, background: '#ffffff' });
      const text = await photo.addLayer({ photoId: canvas, toolId: 'layer:text' });
      await photo.setValues({ photoId: canvas, stepId: text, values: { text: 'Hi' } });
      return canvas.photoId;
    `);
    expect(result.isError).toBeFalsy();
    expect(data.failed).toBeUndefined();
    const made = window.committed.get(data.value as string);
    expect(
      made?.steps.find((step) => step.toolId === 'layer:text')?.values,
    ).toMatchObject({ text: 'Hi' });
  });

  test('stops a script that runs too long', async () => {
    const { run } = await connect(createMemoryWindow(), 'propose');
    const { data, result } = await run('await new Promise(() => {});', 1);
    expect(result.isError).toBe(true);
    expect(data.error).toContain('Stopped after 1 s');
  });

  test('keeps what it hands back short', async () => {
    const { run } = await connect(createMemoryWindow(), 'ask');
    const { data } = await run(`
      for (let i = 0; i < 100; i++) console.log('line', i, 'x'.repeat(1000));
      return 'y'.repeat(20000);
    `);
    const logs = data.logs as unknown as string[];
    expect(logs).toHaveLength(41);
    expect(logs.at(-1)).toBe('… 60 more lines');
    expect(logs[0]?.length).toBeLessThan(450);
    expect(String(data.value).length).toBeLessThan(8100);
    expect(String(data.value)).toContain('more characters');
  });

  test('tells the window what it says it does, each change and its end', async () => {
    const heard: unknown[] = [];
    const { run } = await connect(createMemoryWindow(), 'propose', {
      narrate: {
        start: (narration) => heard.push(['start', narration]),
        change: (runId, change) => heard.push(['change', runId, change]),
        end: (runId, outcome) => heard.push(['end', runId, outcome]),
      },
    });
    await run(POSTER, null, {
      say: 'Three lines of sale text.',
      steps: ['Add the words', 'x'.repeat(100)],
      asked: 'a sale poster',
    });
    const runId = (heard[0] as [string, { runId: string }])[1].runId;
    expect(heard[0]).toEqual([
      'start',
      {
        runId,
        by: expect.objectContaining({ name: 'Test agent' }),
        asked: 'a sale poster',
        say: 'Three lines of sale text.',
        steps: ['Add the words', 'x'.repeat(60)],
        stop: expect.any(Function),
      },
    ]);
    expect(heard.slice(1)).toEqual([
      ...Array(3).fill([
        'change',
        runId,
        { tool: 'add_layer', did: expect.any(String) },
      ]),
      ['end', runId, {}],
    ]);
    // Left out, it says nothing; a script that fails ends with its error.
    heard.length = 0;
    await run('throw new Error("no");');
    expect(heard[0]).toEqual([
      'start',
      expect.objectContaining({ asked: null, say: null, steps: [] }),
    ]);
    expect(heard[1]).toEqual([
      'end',
      expect.any(String),
      { error: expect.stringContaining('no') },
    ]);
  });

  test('stops when the person stops it, and says so', async () => {
    const window = createMemoryWindow();
    let stop = () => {};
    const { run } = await connect(window, 'propose', {
      narrate: {
        start: (narration) => {
          stop = narration.stop;
        },
        change: () => stop(),
        end: () => {},
      },
    });
    const { data, result } = await run(POSTER);
    expect(result.isError).toBe(true);
    expect(data.error).toContain('The person stopped this script.');
    // The first layer was made before the person stopped it; no more.
    expect(toolsOf(window.drafts.get('beach.jpg'))).toEqual([
      BOARD_TOOL,
      'layer:text',
    ]);
  });
});
