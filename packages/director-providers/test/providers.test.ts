import {
  type Caller,
  type CallRecord,
  DirectorClient,
  DirectorServer,
  EDIT_META,
  type JsonObject,
  type Mode,
  scopesFor,
  undescribedFields,
} from '@photo/director';
import { BOARD_TOOL } from '@photo/engine-director';
import { describe, expect, test } from 'vitest';

import { createDocumentProvider, createRenderProvider } from '../src';
import { createMemoryWindow, type MemoryWindow } from '../testing';

const caller = (mode: Mode): Caller => ({
  principal: { userId: 'local' },
  client: { id: 'test', kind: 'external', name: 'Test agent' },
  scopes: scopesFor(mode),
});

async function connect(window: MemoryWindow, mode: Mode = 'propose') {
  const records: CallRecord[] = [];
  const server = new DirectorServer({
    name: 'photo',
    version: '0',
    providers: [createDocumentProvider(window), createRenderProvider(window)],
    authenticate: async (credential) => caller(credential as Mode),
    onCall: (record) => records.push(record),
  });
  const client = await DirectorClient.connect(server, mode, {
    name: 'test',
    version: '0',
  });
  const call = async (name: string, args: JsonObject) => {
    const result = await client.callTool(name, args);
    return {
      result,
      data: (result.structuredContent ?? {}) as Record<string, never>,
      text: result.content
        .map((part) => (part.type === 'text' ? part.text : ''))
        .join(''),
    };
  };
  return { server, client, call, records };
}

const toolsOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps.map(
    (step) => step.toolId,
  );

describe('the tools as listed', () => {
  test('are named in snake_case, described, and every field says what it is', async () => {
    const { client } = await connect(createMemoryWindow());
    const tools = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      'list_photos',
      'get_photo',
      'list_tools',
      'get_tool',
      'list_recipes',
      'add_tool',
      'add_layer',
      'add_ready_made',
      'apply_recipe',
      'set_values',
      'set_hidden',
      'remove',
      'move',
      'group_into_layer',
      'render_photo',
    ]);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z_]+$/);
      expect(tool.description.length).toBeGreaterThan(60);
      expect(undescribedFields(tool.inputSchema), tool.name).toEqual([]);
    }
    // The whole list stays small: tools are looked up, not all listed.
    expect(JSON.stringify(tools).length).toBeLessThan(16_000);
  });
});

describe('reading', () => {
  test('lists the open photos and the one being edited', async () => {
    const { call } = await connect(createMemoryWindow(['a.jpg', 'b.png']));
    const { data } = await call('list_photos', {});
    expect(data).toMatchObject({
      editing: 'a.jpg',
      photos: [
        { photoId: 'a.jpg', width: 1600, height: 1200, steps: 0 },
        { photoId: 'b.png' },
      ],
    });
  });

  test('gives a tool’s fields as JSON Schema, with defaults', async () => {
    const { call } = await connect(createMemoryWindow());
    const { data } = await call('get_tool', { toolId: 'blur-image' });
    expect(data).toMatchObject({ toolId: 'blur-image', zone: 'layer' });
    const fields = data.fields as { properties: Record<string, unknown> };
    expect(Object.keys(fields.properties)).toEqual(
      Object.keys(data.defaults as object),
    );
    const missing = await call('get_tool', { toolId: 'nope' });
    expect(missing.result.isError).toBe(true);
    expect(missing.text).toContain('list_tools');
  });

  test('lists tools by category, with elements and ready-made layers', async () => {
    const { call } = await connect(createMemoryWindow());
    const all = (await call('list_tools', { category: null })).data;
    expect((all.tools as unknown[]).length).toBeGreaterThan(40);
    expect(all.elements).toContainEqual(
      expect.objectContaining({ toolId: 'layer:text' }),
    );
    expect((all.readyMade as unknown[]).length).toBeGreaterThan(3);
    const some = (await call('list_tools', { category: 'convert' })).data;
    expect(some.elements).toBeUndefined();
    expect(
      (some.tools as { category: string }[]).every(
        (tool) => tool.category === 'convert',
      ),
    ).toBe(true);
  });
});

describe('editing as a proposal', () => {
  test('adds a tool with values, and the next call reads it', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { data, result } = await call('add_tool', {
      photoId: null,
      toolId: 'adjust-colors',
      values: { brightness: 20 },
    });
    expect(data).toMatchObject({
      changed: true,
      proposed: true,
      photoId: 'beach.jpg',
      step: { toolId: 'adjust-colors', values: { brightness: 20 } },
    });
    expect(result._meta?.[EDIT_META]).toMatchObject({ photoId: 'beach.jpg' });
    // Drafted, not committed.
    expect(window.committed.get('beach.jpg')?.steps).toEqual([]);
    const photo = (await call('get_photo', { photoId: 'beach.jpg' })).data;
    expect(photo.proposed).toBe(true);
    expect(photo.layers).toMatchObject([{ toolId: 'adjust-colors' }]);
  });

  test('says what does not fit, by field', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { result, text } = await call('add_tool', {
      photoId: null,
      toolId: 'adjust-colors',
      values: { brightness: 500, sparkle: 1 },
    });
    expect(result.isError).toBe(true);
    expect(text).toContain('- brightness:');
    expect(text).toContain('- sparkle: ');
    expect(text).toContain('has no such field');
    expect(window.taken).toEqual([]);
  });

  test('puts text on a layer of its own, and more on that layer when asked', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const first = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:text',
        values: { text: 'Hello' },
        layerId: null,
      })
    ).data;
    expect(first.layerId).toEqual(expect.any(String));
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: null,
      layerId: first.layerId,
    });
    expect(toolsOf(window)).toEqual([BOARD_TOOL, 'layer:text', 'layer:shape']);
    const wrong = await call('add_layer', {
      photoId: null,
      toolId: 'blur-image',
      values: null,
      layerId: null,
    });
    expect(wrong.text).toContain('add_tool');
  });

  test('changes a step’s values, hides, moves and removes it', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const a = (
      await call('add_tool', {
        photoId: null,
        toolId: 'adjust-colors',
        values: null,
      })
    ).data.step as { stepId: string };
    const b = (
      await call('add_tool', {
        photoId: null,
        toolId: 'blur-image',
        values: null,
      })
    ).data.step as { stepId: string };
    expect(toolsOf(window)).toEqual(['adjust-colors', 'blur-image']);

    const set = (
      await call('set_values', {
        photoId: null,
        stepId: a.stepId,
        values: { contrast: -10 },
      })
    ).data;
    expect(set.step).toMatchObject({ values: { contrast: -10 } });
    const same = (
      await call('set_values', {
        photoId: null,
        stepId: a.stepId,
        values: { contrast: -10 },
      })
    ).data;
    expect(same.changed).toBe(false);

    await call('move', { photoId: null, id: a.stepId, direction: 'up' });
    expect(toolsOf(window)).toEqual(['blur-image', 'adjust-colors']);

    await call('set_hidden', { photoId: null, id: b.stepId, hidden: true });
    const photo = (await call('get_photo', { photoId: null })).data;
    expect(photo.layers).toMatchObject([{ hidden: true }, { hidden: false }]);

    await call('remove', { photoId: null, id: b.stepId });
    expect(toolsOf(window)).toEqual(['adjust-colors']);
    const gone = await call('remove', { photoId: null, id: b.stepId });
    expect(gone.result.isError).toBe(true);
  });

  test('applies a recipe as one group and a ready-made layer as one layer', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const recipes = (await call('list_recipes', {})).data.builtIn as {
      recipeId: string;
      tools: string[];
    }[];
    const recipe = (
      await call('apply_recipe', {
        photoId: null,
        recipeId: recipes[0].recipeId,
      })
    ).data;
    expect(recipe.groupId).toEqual(expect.any(String));
    expect((recipe.steps as unknown[]).length).toBeGreaterThanOrEqual(
      recipes[0].tools.length,
    );
    const badge = (
      await call('add_ready_made', {
        photoId: null,
        presetId: 'sale-badge',
      })
    ).data;
    expect(badge.layerId).toEqual(expect.any(String));
    expect((badge.contains as unknown[]).length).toBeGreaterThan(1);
  });

  test('groups steps onto one layer', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const ids: string[] = [];
    for (const toolId of ['adjust-colors', 'blur-image']) {
      const { data } = await call('add_tool', {
        photoId: null,
        toolId,
        values: null,
      });
      ids.push((data.step as { stepId: string }).stepId);
    }
    const { data } = await call('group_into_layer', {
      photoId: null,
      stepIds: ids,
      name: 'Look',
    });
    expect(data.layerId).toEqual(expect.any(String));
    expect(toolsOf(window)).toEqual([
      BOARD_TOOL,
      'adjust-colors',
      'blur-image',
    ]);
  });
});

describe('what a caller may do', () => {
  test('a caller that may write commits; one that may only ask is refused', async () => {
    const window = createMemoryWindow();
    const auto = await connect(window, 'auto');
    const done = (
      await auto.call('add_tool', {
        photoId: null,
        toolId: 'blur-image',
        values: null,
      })
    ).data;
    expect(done.proposed).toBe(false);
    expect(window.committed.get('beach.jpg')?.steps).toHaveLength(1);

    const ask = await connect(window, 'ask');
    const refused = await ask.call('add_tool', {
      photoId: null,
      toolId: 'blur-image',
      values: null,
    });
    expect(refused.result.isError).toBe(true);
    expect(refused.text).toContain('Not allowed');
    expect(ask.records.at(-1)?.outcome).toBe('denied');
  });

  test('renders a photo to look at, at the size asked', async () => {
    const window = createMemoryWindow();
    const { client } = await connect(window, 'ask');
    const result = await client.callTool('render_photo', {
      photoId: null,
      longestSide: 512,
    });
    expect(result.content[0]).toMatchObject({
      type: 'image',
      mimeType: 'image/webp',
    });
    expect(window.rendered).toEqual([
      { photoId: 'beach.jpg', longestSide: 512 },
    ]);
    const tooBig = await client.callTool('render_photo', {
      photoId: null,
      longestSide: 99_999,
    });
    expect(tooBig.isError).toBe(true);
  });

  test('says so when no photo is open', async () => {
    const { call } = await connect(createMemoryWindow([]));
    const { result, text } = await call('get_photo', { photoId: null });
    expect(result.isError).toBe(true);
    expect(text).toContain('No photo is open');
  });
});
