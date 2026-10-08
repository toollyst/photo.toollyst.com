import {
  type Caller,
  type CallRecord,
  DirectorClient,
  DirectorServer,
  type Mode,
  RUN_META,
  scopesFor,
} from '@photo/director';
import { BOARD_TOOL } from '@photo/engine-director';
import { describe, expect, test } from 'vitest';

import {
  createDocumentProvider,
  createRenderProvider,
  createRunProvider,
  createWorkspaceProvider,
} from '../src';
import { createMemoryWindow, type MemoryWindow, testSandbox } from '../testing';

const caller = (mode: Mode): Caller => ({
  principal: { userId: 'local' },
  client: { id: 'test', kind: 'external', name: 'Test agent' },
  scopes: scopesFor(mode),
});

async function connect(window: MemoryWindow, mode: Mode) {
  const records: CallRecord[] = [];
  const providers = [
    createDocumentProvider(window),
    createRenderProvider(window),
    createWorkspaceProvider(window),
  ];
  const server = new DirectorServer({
    name: 'photo',
    version: '0',
    providers: [
      ...providers,
      createRunProvider({ sandbox: testSandbox }, providers),
    ],
    authenticate: async (credential) => caller(credential as Mode),
    onCall: (record) => records.push(record),
  });
  const client = await DirectorClient.connect(server, mode, {
    name: 'test',
    version: '0',
  });
  const run = async (
    code: string | null,
    timeoutSeconds: number | null = null,
  ) => {
    const result = await client.callTool('run', { code, timeoutSeconds });
    return {
      result,
      data: (result.structuredContent ?? {}) as Record<string, never>,
      text: result.content
        .map((part) => (part.type === 'text' ? part.text : ''))
        .join(''),
    };
  };
  return { run, records };
}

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
    expect(text).toContain('declare const photo');
    expect(text).toContain(
      'addLayer(a: { photoId?, toolId, values?, layerId? })',
    );
    expect(text).toContain('listPhotos()');
    expect(text).toContain('call(tool: string');
    expect(text).not.toContain(' run(');
    expect(text.length).toBeLessThan(3000);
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
        await photo.addTool({ toolId: 'adjust-colors' });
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
      `await photo.addTool({ toolId: 'adjust-colors' });`,
    );
    expect(thrown.result.isError).toBe(true);
    expect(thrown.data.error).toContain('Not allowed');
    expect(window.taken).toEqual([]);
  });

  test('says what went wrong in a call, and what had changed before it', async () => {
    const window = createMemoryWindow();
    const { run } = await connect(window, 'propose');
    const { data, result } = await run(`
      await photo.addTool({ toolId: 'adjust-colors', values: { brightness: 20 } });
      await photo.addTool({ toolId: 'adjust-colors', values: { brightness: 500 } });
    `);
    expect(result.isError).toBe(true);
    expect(data.error).toContain('brightness');
    expect(data.changed).toEqual([
      expect.objectContaining({ tool: 'add_tool', did: expect.any(String) }),
    ]);
    const unknown = await run(`return await photo.call('nope', {});`);
    expect(unknown.data.error).toContain('no tool "nope"');
  });

  test('reads back what it changed, through the same calls', async () => {
    const window = createMemoryWindow();
    const { run } = await connect(window, 'propose');
    const { data } = await run(`
      const { step } = await photo.addTool({ toolId: 'adjust-colors' });
      await photo.setValues({ stepId: step.stepId, values: { brightness: 30 } });
      const { layers, proposed } = await photo.getPhoto();
      return { layers: layers.length, proposed };
    `);
    expect(data.value).toEqual({ layers: 1, proposed: true });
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
});
