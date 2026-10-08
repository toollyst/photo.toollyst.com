import {
  type Caller,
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

import { createFilesProvider } from '../src';
import { createMemoryWindow, type MemoryWindow } from '../testing';
import { connectAgent } from './connect';

const caller = (mode: Mode): Caller => ({
  principal: { userId: 'local' },
  client: { id: 'test', kind: 'external', name: 'Test agent' },
  scopes: scopesFor(mode),
});

/** An agent whose failed calls come back to look at, not thrown. */
async function connect(window: MemoryWindow, mode: Mode = 'propose') {
  const agent = await connectAgent(window, mode);
  return { ...agent, call: agent.attempt };
}

const toolsOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps.map(
    (step) => step.toolId,
  );

describe('the tools as listed', () => {
  test('are a few, named in snake_case, described, every field saying what it is', async () => {
    const { client } = await connect(createMemoryWindow());
    const tools = await client.listTools();
    // The rest are run's methods, found with help (inventory.test.ts).
    expect(tools.map((tool) => tool.name)).toEqual([
      'list_photos',
      'get_photo',
      'render_photo',
      'export',
      'check',
      'run',
      'help',
    ]);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z_]+$/);
      expect(tool.description.length).toBeGreaterThan(60);
      expect(undescribedFields(tool.inputSchema), tool.name).toEqual([]);
    }
    // The whole list stays small (docs/desktop-strategy.md §1, item 2).
    expect(JSON.stringify(tools).length).toBeLessThan(7_500);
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
      stepId: expect.any(String),
      added: [{ toolId: 'adjust-colors', summary: expect.any(String) }],
    });
    expect(result._meta?.[EDIT_META]).toMatchObject({ photoId: 'beach.jpg' });
    // Drafted, not committed.
    expect(window.committed.get('beach.jpg')?.steps).toEqual([]);
    const photo = (
      await call('get_photo', { photoId: 'beach.jpg', detail: null })
    ).data;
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

  test('puts a tool on a layer when asked: it changes only what is on it', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const text = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:text',
        values: null,
        layerId: null,
      })
    ).data;
    const blur = (
      await call('add_tool', {
        photoId: null,
        toolId: 'blur-image',
        values: null,
        layerId: text.layerId,
      })
    ).data;
    const steps = window.drafts.get('beach.jpg')?.steps ?? [];
    expect(steps.find((step) => step.id === blur.stepId)?.groupId).toBe(
      text.layerId,
    );
    const wrong = await call('add_tool', {
      photoId: null,
      toolId: 'blur-image',
      values: null,
      layerId: 'nope',
    });
    expect(wrong.text).toContain('no layer nope');
  });

  test('names a new layer for what is on it', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const star = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: { shape: 'star' },
        layerId: null,
      })
    ).data;
    const plain = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: null,
        layerId: null,
      })
    ).data;
    const photo = (await call('get_photo', { photoId: null, detail: null }))
      .data;
    const names = Object.fromEntries(
      (photo.layers as { groupId: string; name: string }[]).map((layer) => [
        layer.groupId,
        layer.name,
      ]),
    );
    expect(names[star.layerId as string]).toBe('Star');
    expect(names[plain.layerId as string]).toBe('Shape');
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
    ).data as unknown as { stepId: string };
    const b = (
      await call('add_tool', {
        photoId: null,
        toolId: 'blur-image',
        values: null,
      })
    ).data as unknown as { stepId: string };
    expect(toolsOf(window)).toEqual(['adjust-colors', 'blur-image']);

    const set = (
      await call('set_values', {
        photoId: null,
        stepId: a.stepId,
        values: { contrast: -10 },
      })
    ).data;
    expect(set.edited).toMatchObject([
      { stepId: a.stepId, set: { contrast: -10 } },
    ]);
    // Only what changed comes back.
    expect(set.added).toBeUndefined();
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
    const photo = (await call('get_photo', { photoId: null, detail: null }))
      .data;
    expect(photo.layers).toMatchObject([{ hidden: true }, {}]);
    expect((photo.layers as object[])[1]).not.toHaveProperty('hidden');

    await call('remove', { photoId: null, id: b.stepId });
    expect(toolsOf(window)).toEqual(['adjust-colors']);
    const gone = await call('remove', { photoId: null, id: b.stepId });
    expect(gone.result.isError).toBe(true);
  });

  test('sets any prop of a step’s layers by path, with its fields in one change', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const { stepId } = (
      await call('add_tool', {
        photoId: null,
        toolId: 'blur-image',
        values: null,
      })
    ).data as unknown as { stepId: string };
    const taken = window.taken.length;
    const set = (
      await call('set_values', {
        photoId: null,
        stepId,
        values: { radius: 5 },
        props: { 'blur.opacity': 40, 'blur.blend': 'multiply' },
      })
    ).data;
    expect(set.edited).toMatchObject([
      {
        stepId,
        set: { radius: 5 },
        props: { 'blur.opacity': 40, 'blur.blend': 'multiply' },
      },
    ]);
    expect(window.taken.length).toBe(taken + 1);
    const wrong = await call('set_values', {
      photoId: null,
      stepId,
      values: null,
      props: { 'blur.sparkle': 1, 'nope.opacity': 1, 'blur.opacity': 500 },
    });
    expect(wrong.result.isError).toBe(true);
    expect(wrong.text).toContain('- blur.sparkle: not a prop');
    expect(wrong.text).toContain('- nope.opacity: not a prop');
    expect(wrong.text).toContain('- blur.opacity:');
  });

  test('paints brush strokes and puts on a color look from a .cube file', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const painted = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:paint',
        values: {
          strokes: [
            {
              points: [0.1, 0.1, 0.9, 0.9],
              size: 3,
              erase: false,
              color: '#ff0000',
              soft: null,
            },
          ],
        },
        layerId: null,
      })
    ).data;
    // What was painted is counted, not said back point by point.
    expect(painted.added).toContainEqual(
      expect.objectContaining({ toolId: 'layer:paint', summary: '1 stroke' }),
    );
    const full = (
      await call('get_photo', { photoId: null, detail: painted.stepId })
    ).data;
    expect((full.values as { strokes: unknown }).strokes).toEqual([
      { points: [0.1, 0.1, 0.9, 0.9], size: 3, erase: false, color: '#ff0000' },
    ]);
    const cube = [
      'LUT_3D_SIZE 2',
      ...['0 0 0', '1 0 0', '0 1 0', '1 1 0'],
      ...['0 0 1', '1 0 1', '0 1 1', '1 1 1'],
    ].join('\n');
    const look = await call('add_tool', {
      photoId: null,
      toolId: 'apply-lut',
      values: { lut: { name: 'Same', cube } },
    });
    expect(look.result.isError).toBeFalsy();
    // The table is named, never spelled out.
    expect(look.text.length).toBeLessThan(600);
    const read = (await call('get_photo', { photoId: null, detail: 'layers' }))
      .text;
    expect(read).toContain('"lut":{"name":"Same"}');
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
    expect((recipe.added as unknown[]).length).toBeGreaterThanOrEqual(
      recipes[0].tools.length,
    );
    const badge = (
      await call('add_ready_made', {
        photoId: null,
        presetId: 'sale-badge',
      })
    ).data;
    expect(badge.layerId).toEqual(expect.any(String));
    // The layer, and each thing on it.
    expect((badge.added as object[])[0]).toMatchObject({
      groupId: badge.layerId,
      kind: 'layer',
    });
    expect((badge.added as unknown[]).length).toBeGreaterThan(2);
  });

  test('names the group of a recipe made only of layers', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const recipe = (
      await call('apply_recipe', { photoId: null, recipeId: 'shop-promo' })
    ).data;
    expect(recipe.groupId).toEqual(expect.any(String));
    // The id hides the recipe and every layer in it.
    const hidden = await call('set_hidden', {
      photoId: null,
      id: recipe.groupId,
      hidden: true,
    });
    expect(hidden.result.isError).toBeFalsy();
    expect(hidden.data.changed).toBe(true);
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
      ids.push(data.stepId as string);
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

describe('the rest of what the Layers window does', () => {
  /** A text layer with a shape on it; returns the layer and the text step. */
  async function layered(call: Awaited<ReturnType<typeof connect>>['call']) {
    const text = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:text',
        values: { text: 'Hello' },
        layerId: null,
      })
    ).data;
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: null,
      layerId: text.layerId,
    });
    return {
      layerId: text.layerId as string,
      textId: text.stepId as string,
    };
  }

  test('locks and unlocks, and says when it already is', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { layerId, textId } = await layered(call);
    const lock = (args: object) =>
      call('layer', {
        photoId: null,
        name: null,
        strength: null,
        with: null,
        ...args,
      });
    expect((await lock({ id: layerId, action: 'lock' })).data.changed).toBe(
      true,
    );
    expect((await lock({ id: layerId, action: 'lock' })).data.changed).toBe(
      false,
    );
    expect((await lock({ id: textId, action: 'lock' })).data.changed).toBe(
      true,
    );
    const photo = (await call('get_photo', { photoId: null, detail: null }))
      .data;
    expect(photo.layers).toMatchObject([{ groupId: layerId, locked: true }]);
    expect((await lock({ id: layerId, action: 'unlock' })).data.changed).toBe(
      true,
    );
  });

  test('duplicates a layer and gives the copy’s id, renames and ungroups it', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { layerId } = await layered(call);
    const act = (args: object) =>
      call('layer', {
        photoId: null,
        name: null,
        strength: null,
        with: null,
        ...args,
      });
    const copy = (await act({ id: layerId, action: 'duplicate' })).data;
    expect(copy.copyId).toEqual(expect.any(String));
    expect(copy.copyId).not.toBe(layerId);
    expect(toolsOf(window)).toEqual([
      BOARD_TOOL,
      'layer:text',
      'layer:shape',
      BOARD_TOOL,
      'layer:text',
      'layer:shape',
    ]);
    await act({ id: copy.copyId, action: 'rename', name: 'Title copy' });
    const named = (await call('get_photo', { photoId: null, detail: null }))
      .data;
    expect(named.layers).toMatchObject([{}, { name: 'Title copy' }]);
    await act({ id: copy.copyId, action: 'ungroup' });
    expect(toolsOf(window)).toEqual([
      BOARD_TOOL,
      'layer:text',
      'layer:shape',
      'layer:text',
      'layer:shape',
    ]);
    const onStep = await act({
      id: (await layered(call)).textId,
      action: 'rename',
      name: 'x',
    });
    expect(onStep.result.isError).toBe(true);
    expect(onStep.text).toContain('works on a group');
  });

  test('sets a recipe’s strength', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const recipes = (await call('list_recipes', {})).data.builtIn as {
      recipeId: string;
    }[];
    const { groupId } = (
      await call('apply_recipe', {
        photoId: null,
        recipeId: recipes[0].recipeId,
      })
    ).data;
    await call('layer', {
      photoId: null,
      id: groupId,
      action: 'strength',
      name: null,
      strength: 40,
      with: null,
    });
    const photo = (await call('get_photo', { photoId: null, detail: null }))
      .data;
    expect(JSON.stringify(photo.layers)).toContain('"strength":40');
  });

  test('merges layers, rasterizes one and stamps the photo into Pixels layers', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { layerId, textId } = await layered(call);
    const act = (args: object) =>
      call('layer', {
        photoId: null,
        name: null,
        strength: null,
        with: null,
        ...args,
      });
    // Nothing under the only layer: there is nothing to merge it into.
    const alone = await act({ id: layerId, action: 'merge' });
    expect(alone.result.isError).toBe(true);
    expect(alone.text).toContain('Nothing to merge');
    const flat = (await act({ id: textId, action: 'rasterize' })).data;
    expect(flat.changed).toBe(true);
    expect(flat.stepId).toEqual(expect.any(String));
    expect(toolsOf(window)).toEqual([
      BOARD_TOOL,
      'layer:bitmap',
      'layer:shape',
    ]);
    const second = await layered(call);
    await act({ id: layerId, action: 'merge', with: [second.layerId] });
    expect(toolsOf(window)).toEqual([BOARD_TOOL, 'layer:bitmap']);
    await act({ id: layerId, action: 'stamp' });
    expect(toolsOf(window)).toEqual([
      BOARD_TOOL,
      'layer:bitmap',
      BOARD_TOOL,
      'layer:bitmap',
    ]);
    expect(window.baked.map(({ plan }) => plan.clear)).toEqual([
      true,
      true,
      false,
    ]);
    // Proposed, like every edit: the person accepts or discards it.
    expect(window.committed.get('beach.jpg')?.steps).toEqual([]);
  });

  test('copies a photo’s layers to every other photo, each as its own change', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg', 'c.jpg']);
    const { call } = await connect(window);
    await call('add_tool', {
      photoId: 'a.jpg',
      toolId: 'blur-image',
      values: null,
    });
    const { data } = await call('copy_to_all_photos', { photoId: 'a.jpg' });
    expect(
      (data.photos as { photoId: string }[]).map((p) => p.photoId),
    ).toEqual(['b.jpg', 'c.jpg']);
    expect(toolsOf(window, 'b.jpg')).toEqual(['blur-image']);
    expect(toolsOf(window, 'c.jpg')).toEqual(['blur-image']);
    const alone = await (await connect(createMemoryWindow())).call(
      'copy_to_all_photos',
      { photoId: null },
    );
    expect(alone.text).toContain('nothing to copy to');
  });

  test('undo and redo need permission to change photos directly', async () => {
    const window = createMemoryWindow();
    const proposing = await connect(window);
    const refused = await proposing.call('undo', {
      photoId: null,
      redo: false,
    });
    expect(refused.text).toContain('Not allowed');
    const auto = await connect(window, 'auto');
    await auto.call('add_tool', {
      photoId: null,
      toolId: 'blur-image',
      values: null,
    });
    expect(toolsOf(window)).toEqual(['blur-image']);
    const undone = (await auto.call('undo', { photoId: null, redo: false }))
      .data;
    expect(undone).toMatchObject({ changed: true });
    expect(toolsOf(window)).toEqual([]);
    await auto.call('undo', { photoId: null, redo: true });
    expect(toolsOf(window)).toEqual(['blur-image']);
    const nothing = (await auto.call('undo', { photoId: null, redo: true }))
      .data;
    expect(nothing.changed).toBe(false);
  });
});

describe('aligning', () => {
  test('lines layers up to the canvas or each other', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const add = async (x: number) =>
      (
        await call('add_layer', {
          photoId: null,
          toolId: 'layer:shape',
          values: {
            placement: { x, y: 0.2, width: 0.1, height: 0.1, rotation: 0 },
          },
          layerId: null,
        })
      ).data.layerId as string;
    const a = await add(0.1);
    const b = await add(0.6);
    const done = (
      await call('align', { photoId: null, ids: [a, b], how: 'left' })
    ).data;
    expect(done).toMatchObject({ changed: true, did: 'Align left' });
    const photo = (await call('get_photo', { photoId: null, detail: 'layers' }))
      .data;
    expect(JSON.stringify(photo.layers).match(/"x":0\.1\b/g)).toHaveLength(2);
    const two = await call('align', {
      photoId: null,
      ids: [a, b],
      how: 'distribute-horizontal',
    });
    expect(two.data.changed).toBe(false);
  });

  test('a layer’s own opacity and blend show where its line is', async () => {
    const { call } = await connect(createMemoryWindow(), 'auto');
    const { layerId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: {},
        layerId: null,
      })
    ).data;
    await call('set_values', {
      photoId: null,
      stepId: layerId,
      values: { opacity: 40, blend: 'multiply' },
    });
    const { layers } = (
      await call('get_photo', { photoId: null, detail: 'layers' })
    ).data;
    expect(layers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          groupId: layerId,
          values: { opacity: 40, blend: 'multiply' },
        }),
      ]),
    );
  });

  test('arranges several in a grid or round a circle from a script, one undo each', async () => {
    const window = createMemoryWindow();
    const { run } = await connect(window, 'auto');
    const { data } = await run(`
      const ids = [];
      for (let i = 0; i < 4; i++) {
        const { layerId } = await photo.addLayer({ toolId: 'layer:shape', values: { placement: { x: 0, y: 0, width: 0.1, height: 0.1, rotation: 0 } } });
        ids.push(layerId);
      }
      const grid = await photo.arrange({ ids, how: 'grid', gap: 0 });
      const ring = await photo.arrange({ ids, how: 'circle', radius: 0.3 });
      return [grid.did, ring.did];
    `);
    expect(data.value).toEqual(['Arrange in a grid', 'Arrange in a circle']);
    const xs = (window.committed.get('beach.jpg')?.steps ?? []).flatMap(
      (step) => {
        const placement = step.values.placement as { x: number } | undefined;
        return placement ? [placement.x] : [];
      },
    );
    // Round a circle on the 1600 × 1200 canvas: the first at the top middle.
    expect(xs[0]).toBeCloseTo(0.5 - 0.1 / 2);
    expect(window.taken.at(-1)?.label).toBe('Arrange in a circle');
  });

  test('moves, scales and turns several together, in one undo', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const add = async (x: number) =>
      (
        await call('add_layer', {
          photoId: null,
          toolId: 'layer:shape',
          values: {
            placement: { x, y: 0.2, width: 0.1, height: 0.1, rotation: 0 },
          },
          layerId: null,
        })
      ).data.layerId as string;
    const a = await add(0.1);
    const b = await add(0.5);
    const boxes = async () => {
      const photo = (
        await call('get_photo', { photoId: null, detail: 'layers' })
      ).data;
      return [
        ...JSON.stringify(photo.layers).matchAll(
          /"placement":\{"x":(-?[\d.]+)/g,
        ),
      ].map((match) => Number(match[1]));
    };
    const moved = await call('transform', {
      photoId: null,
      ids: [a, b],
      to: null,
      by: [0.1, 0],
      scale: null,
      rotate: null,
    });
    expect(moved.data).toMatchObject({ changed: true, did: 'Move items' });
    expect((await boxes()).map((x) => Math.round(x * 100))).toEqual([20, 60]);
    // Twice the size about the middle of the box around them (0.2–0.7).
    const scaled = await call('transform', {
      photoId: null,
      ids: [a, b],
      to: null,
      by: null,
      scale: 2,
      rotate: null,
    });
    expect(scaled.data).toMatchObject({ did: 'Scale items' });
    expect((await boxes()).map((x) => Math.round(x * 100))).toEqual([-5, 75]);
    await call('undo', { photoId: null, redo: false });
    expect((await boxes()).map((x) => Math.round(x * 100))).toEqual([20, 60]);
    const none = await call('transform', {
      photoId: null,
      ids: ['nothing'],
      to: null,
      by: [0.1, 0],
      scale: null,
      rotate: null,
    });
    expect(none.data.changed).toBe(false);
  });
});

describe('reshape and liquify', () => {
  const layers = async (call: Awaited<ReturnType<typeof connect>>['call']) =>
    JSON.stringify(
      (await call('get_photo', { photoId: null, detail: 'layers' })).data
        .layers,
    );

  test('flips and slants items, bends pictures, in one undo per call', async () => {
    const window = createMemoryWindow(['beach.jpg', 'logo.png']);
    const { call } = await connect(window, 'auto');
    const shape = (
      await call('add_layer', {
        photoId: 'beach.jpg',
        toolId: 'layer:shape',
        values: {
          placement: { x: 0.1, y: 0.2, width: 0.2, height: 0.2, rotation: 0 },
        },
        layerId: null,
      })
    ).data.stepId as string;
    const both = await call('reshape', {
      photoId: 'beach.jpg',
      ids: [shape],
      flip: 'horizontal',
      skew: [20, 0],
      corners: null,
      warp: null,
    });
    expect(both.data).toMatchObject({
      changed: true,
      did: 'Flip horizontal, Skew',
    });
    expect(await layers(call)).toMatch(/"flipX":true,"skewX":20/);
    // Moving the box anew keeps its flip and slant.
    await call('set_values', {
      photoId: 'beach.jpg',
      stepId: shape,
      values: {
        placement: { x: 0.5, y: 0.2, width: 0.2, height: 0.2, rotation: 0 },
      },
    });
    expect(await layers(call)).toMatch(/"x":0.5,.*"flipX":true/);
    // A shape does not bend.
    const refused = await call('reshape', {
      photoId: 'beach.jpg',
      ids: [shape],
      flip: null,
      skew: null,
      corners: [0, 0, 1, 0, 1, 1, 0, 1],
      warp: null,
    });
    expect(refused.result.isError).toBe(true);
    expect(refused.text).toContain('image or Pixels');

    const image = (
      await call('add_layer', {
        photoId: 'beach.jpg',
        toolId: 'layer:image',
        values: { photos: ['logo.png'] },
        layerId: null,
      })
    ).data.stepId as string;
    const bent = await call('reshape', {
      photoId: 'beach.jpg',
      ids: [image],
      flip: null,
      skew: null,
      corners: [0.3, 0.3, 0.7, 0.35, 0.7, 0.65, 0.3, 0.7],
      warp: { style: 'arc', bend: 40, mesh: null },
    });
    expect(bent.data).toMatchObject({ changed: true, did: 'Distort, Warp' });
    expect(await layers(call)).toMatch(/"corners":\[.*"warp":\{"columns":5/);
    const crossed = await call('reshape', {
      photoId: 'beach.jpg',
      ids: [image],
      flip: null,
      skew: null,
      corners: [0.3, 0.3, 0.7, 0.3, 0.3, 0.7, 0.7, 0.7],
      warp: null,
    });
    expect(crossed.result.isError).toBe(true);
    await call('undo', { photoId: 'beach.jpg', redo: false });
    expect(await layers(call)).not.toContain('"corners"');
  });

  test('adds a liquify layer with strokes, then more to it', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const stroke = {
      mode: 'push',
      size: 20,
      strength: 80,
      points: [0.3, 0.5, 0.6, 0.5],
    };
    const made = await call('liquify', {
      photoId: null,
      stepId: null,
      strokes: [stroke],
    });
    expect(made.data).toMatchObject({ changed: true });
    const stepId = made.data.stepId as string;
    expect(toolsOf(window)).toContain('layer:liquify');
    const more = await call('liquify', {
      photoId: null,
      stepId,
      strokes: [{ ...stroke, mode: 'bloat', points: [0.5, 0.5] }],
    });
    expect(more.data).toMatchObject({ changed: true, did: 'Liquify' });
    expect(await layers(call)).toContain('"summary":"2 strokes"');
    const strokes = window.committed
      .get('beach.jpg')
      ?.steps.find((step) => step.id === stepId)?.values.strokes as {
      mode: string;
    }[];
    expect(strokes.map((each) => each.mode)).toEqual(['push', 'bloat']);
    const wrong = await call('liquify', {
      photoId: null,
      stepId: 'nothing',
      strokes: [stroke],
    });
    expect(wrong.result.isError).toBe(true);
  });
});

describe('recipes', () => {
  test('saves a photo’s layers as a recipe, renames, links and removes it', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const empty = await call('save_recipe', {
      photoId: null,
      name: 'Nothing',
      ids: null,
    });
    expect(empty.text).toContain('no layers to save');
    await call('add_tool', {
      photoId: null,
      toolId: 'blur-image',
      values: null,
    });
    const step = (
      await call('add_tool', {
        photoId: null,
        toolId: 'adjust-colors',
        values: null,
      })
    ).data as unknown as { stepId: string };
    // A proposal is part of what the agent built: it saves too.
    const saved = (
      await call('save_recipe', { photoId: null, name: 'Soft', ids: null })
    ).data;
    expect(saved).toMatchObject({
      name: 'Soft',
      tools: ['blur-image', 'adjust-colors'],
    });
    const only = (
      await call('save_recipe', {
        photoId: null,
        name: 'Colors',
        ids: [step.stepId],
      })
    ).data;
    expect(only.tools).toEqual(['adjust-colors']);
    const listed = (await call('list_recipes', {})).data.saved;
    expect(listed).toMatchObject([{ name: 'Soft' }, { name: 'Colors' }]);

    const link = (await call('recipe_link', { recipeId: saved.recipeId })).data;
    expect(link.link).toContain('#recipe=');

    // Renaming and removing need permission to change things directly.
    const refused = await call('recipe', {
      recipeId: saved.recipeId,
      action: 'remove',
      name: null,
    });
    expect(refused.text).toContain('Not allowed');
    const auto = await connect(window, 'auto');
    await auto.call('recipe', {
      recipeId: saved.recipeId,
      action: 'rename',
      name: 'Softer',
    });
    await auto.call('recipe', {
      recipeId: only.recipeId,
      action: 'remove',
      name: null,
    });
    expect((await call('list_recipes', {})).data.saved).toMatchObject([
      { name: 'Softer' },
    ]);
    const builtIn = (await call('list_recipes', {})).data.builtIn as {
      recipeId: string;
    }[];
    const fixed = await auto.call('recipe', {
      recipeId: builtIn[0].recipeId,
      action: 'remove',
      name: null,
    });
    expect(fixed.text).toContain('built-in');
  });
});

describe('photos as documents', () => {
  test('starts a blank canvas, which becomes the one being edited', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const made = (
      await call('new_canvas', {
        width: 1080,
        height: 1920,
        background: 'transparent',
        name: 'Story',
      })
    ).data;
    expect(made.photoId).toEqual(expect.any(String));
    expect(window.activeId).toBe(made.photoId);
    const listed = (await call('list_photos', {})).data.photos as {
      photoId: string;
    }[];
    expect(listed.map((photo) => photo.photoId)).toContain(made.photoId);
    const huge = await call('new_canvas', {
      width: 20000,
      height: 10,
      background: '#ffffff',
      name: null,
    });
    expect(huge.text).toContain('width');
    const color = await call('new_canvas', {
      width: 10,
      height: 10,
      background: 'blue',
      name: null,
    });
    expect(color.result.isError).toBe(true);
  });
});

describe('opening a picture an agent brings', () => {
  test('opens base64 as a new photo, naming it by its kind', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const opened = (
      await call('open_image', {
        name: 'logo',
        mimeType: 'image/png',
        data: 'iVBORw0KGgo=',
        photoId: null,
      })
    ).data;
    expect(opened).toEqual({ photoId: 'logo.png', name: 'logo.png' });
    expect(window.activeId).toBe('logo.png');
    const bad = await call('open_image', {
      name: 'x.png',
      mimeType: 'image/png',
      data: 'data:image/png;base64,iVBOR',
      photoId: null,
    });
    expect(bad.text).toContain('not base64');
  });

  test('says what a Photoshop file left out', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const opened = await call('open_image', {
      name: 'poster.psd',
      mimeType: 'image/vnd.adobe.photoshop',
      data: 'OEJQUw==',
      photoId: null,
    });
    expect(opened.data).toEqual({
      photoId: 'poster.psd',
      name: 'poster.psd',
      skipped: ['Adjustment layers'],
    });
  });
});

describe('duplicating and renaming', () => {
  test('a copy keeps the layers; a new name shows everywhere', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    await call('add_tool', {
      photoId: null,
      toolId: 'blur-image',
      values: null,
    });
    const copy = (await call('duplicate_photo', { photoId: null })).data;
    expect(copy.photoId).toBe('beach.jpg copy');
    expect(window.activeId).toBe('beach.jpg copy');
    await call('rename_photo', { photoId: 'beach.jpg', name: 'Sea.jpg' });
    const photos = (await call('list_photos', {})).data.photos as {
      name: string;
    }[];
    expect(photos.map((photo) => photo.name)).toEqual([
      'Sea.jpg',
      'beach.jpg copy',
    ]);
  });
});

describe('works edited before', () => {
  test('finds yesterday’s photo and opens it', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'ask');
    const listed = (await call('list_recent', { name: null, limit: null }))
      .data as unknown as {
      today: string;
      works: { workId: string; name: string; edited: string }[];
    };
    expect(listed.works.map((work) => work.name)).toEqual([
      'rooftop.jpg',
      'Spring menu',
      'image.png',
    ]);
    expect(listed.works[0]).toMatchObject({ editedBy: 'Claude' });
    const byName = (await call('list_recent', { name: 'MENU', limit: 1 }))
      .data as unknown as { works: { workId: string; canvas?: boolean }[] };
    expect(byName.works).toEqual([
      expect.objectContaining({ workId: 'work-menu', canvas: true }),
    ]);

    // Opening needs more than looking.
    const asked = await call('open_recent', { workId: 'work-rooftop' });
    expect(asked.result.isError).toBe(true);
    const { call: open } = await connect(window, 'propose');
    const opened = await open('open_recent', { workId: 'work-rooftop' });
    expect(opened.data).toEqual({ photoId: 'work-rooftop' });
    expect(window.activeId).toBe('work-rooftop');
    const again = (await open('list_recent', { name: 'rooftop', limit: null }))
      .data as unknown as { works: { open?: boolean }[] };
    expect(again.works[0].open).toBe(true);
  });

  test('says when the person has to pick the photo again', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'propose');
    const opened = await call('open_recent', { workId: 'work-pasted' });
    expect(opened.data).toMatchObject({ photoId: null });
    expect(String(opened.data.waiting)).toMatch(/pick/);
    const none = await call('open_recent', { workId: 'nothing' });
    expect(none.result.isError).toBe(true);
  });
});

describe('the finished file', () => {
  test('comes back as an embedded file, for an agent that may look', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'ask');
    const { result } = await call('export', {
      photoId: null,
      saveFor: 'instagram',
      format: null,
    });
    expect(result.content[0]).toMatchObject({
      type: 'resource',
      resource: { mimeType: 'image/jpeg', blob: '/9j/4AAQ' },
    });
    await call('export', { photoId: null, saveFor: 'original', format: 'svg' });
    await call('export', {
      photoId: null,
      saveFor: 'original',
      format: 'project',
    });
    expect(window.exported).toEqual([
      { photoId: 'beach.jpg', saveFor: 'instagram', format: null },
      { photoId: 'beach.jpg', saveFor: 'original', format: 'svg' },
      { photoId: 'beach.jpg', saveFor: 'original', format: 'project' },
    ]);
  });
});

describe('files on the computer', () => {
  test('go through the app, which says when the person said no', async () => {
    const window = createMemoryWindow();
    const asked: string[] = [];
    const server = new DirectorServer({
      name: 'photo',
      version: '0',
      providers: [
        createFilesProvider({
          photos: window.photos,
          async openFile(_context, path) {
            asked.push(`open ${path}`);
            if (path.startsWith('/outside')) {
              throw new Error('The person did not allow it.');
            }
            return { photoId: 'opened.jpg', path };
          },
          async saveFile(_context, photoId, path, saveFor, format) {
            asked.push(`save ${photoId} ${path} ${saveFor} ${format}`);
            return { path, bytes: 10 };
          },
        }),
      ],
      authenticate: async () => caller('propose'),
    });
    const client = await DirectorClient.connect(server, 'propose', {
      name: 'test',
      version: '0',
    });
    const opened = await client.callTool('open_file', { path: '~/a.jpg' });
    expect(opened.structuredContent).toEqual({
      photoId: 'opened.jpg',
      path: '~/a.jpg',
    });
    const refused = await client.callTool('open_file', {
      path: '/outside/b.jpg',
    });
    expect(refused.isError).toBe(true);
    await client.callTool('save_file', {
      photoId: null,
      path: '~/out.jpg',
      saveFor: 'small',
      format: null,
    });
    await client.callTool('save_file', {
      photoId: null,
      path: '~/out.svg',
      saveFor: 'original',
      format: 'svg',
    });
    expect(asked).toEqual([
      'open ~/a.jpg',
      'open /outside/b.jpg',
      'save beach.jpg ~/out.jpg small null',
      'save beach.jpg ~/out.svg original svg',
    ]);
  });
});

describe('the workspace', () => {
  test('says what shows and moves it', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const { call } = await connect(window);
    expect((await call('get_workspace', {})).data).toEqual({
      showing: { kind: 'photo', photoId: 'a.jpg', name: 'a.jpg' },
      open: [
        { photoId: 'a.jpg', name: 'a.jpg' },
        { photoId: 'b.jpg', name: 'b.jpg' },
      ],
    });

    await call('show', { what: 'photo', photoId: 'b.jpg' });
    expect(window.activeId).toBe('b.jpg');
    await call('show', { what: 'home', photoId: null });
    expect((await call('get_workspace', {})).data.showing).toEqual({
      kind: 'home',
    });
    expect(window.activeId).toBeNull();
    const noId = await call('show', { what: 'photo', photoId: null });
    expect(noId.text).toContain('Give the photoId');
  });

  test('selects a step and shows its photo', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const { call } = await connect(window, 'auto');
    const step = (
      await call('add_tool', {
        photoId: 'b.jpg',
        toolId: 'blur-image',
        values: null,
      })
    ).data as unknown as { stepId: string };
    await call('select', { photoId: 'b.jpg', id: 'output' });
    await call('select', { photoId: 'b.jpg', id: step.stepId });
    expect(window.committed.get('b.jpg')?.selection).toEqual({
      kind: 'step',
      stepId: step.stepId,
    });
    expect(window.activeId).toBe('b.jpg');
    const missing = await call('select', { photoId: 'b.jpg', id: 'nope' });
    expect(missing.text).toContain('no step or group nope');
  });

  test('closing a photo needs permission to change photos directly', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const refused = await (await connect(window)).call('close_photo', {
      photoId: 'a.jpg',
    });
    expect(refused.text).toContain('Not allowed');
    await (await connect(window, 'auto')).call('close_photo', {
      photoId: 'a.jpg',
    });
    const { data } = await (await connect(window)).call('list_photos', {});
    expect(data.photos).toMatchObject([{ photoId: 'b.jpg' }]);
  });

  test('a picture of the window, only where the app can take one', async () => {
    const window = createMemoryWindow();
    expect(
      (await (await connect(window)).client.listTools()).map((t) => t.name),
    ).not.toContain('capture_window');
    window.capture = async () => ({
      data: 'iVBORw0KGgo=',
      mimeType: 'image/png',
      width: 1440,
      height: 900,
    });
    const { result } = await (await connect(window, 'ask')).call(
      'capture_window',
      {},
    );
    expect(result.content[0]).toMatchObject({
      type: 'image',
      mimeType: 'image/png',
    });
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
      longestSide: 300,
      region: null,
    });
    expect(result.content[0]).toMatchObject({
      type: 'image',
      mimeType: 'image/webp',
    });
    await client.callTool('render_photo', {
      photoId: null,
      longestSide: null,
      region: { x: 0.5, y: 0.5, width: 0.8, height: 0.25 },
    });
    expect(window.rendered).toEqual([
      { photoId: 'beach.jpg', longestSide: 300 },
      // 512 unless asked; a part of the picture stays inside it.
      {
        photoId: 'beach.jpg',
        longestSide: 512,
        region: { x: 0.5, y: 0.5, width: 0.5, height: 0.25 },
      },
    ]);
    const tooBig = await client.callTool('render_photo', {
      photoId: null,
      longestSide: 99_999,
      region: null,
    });
    expect(tooBig.isError).toBe(true);
  });

  test('frames a layer to look at it closely', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const { layerId, stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        values: {
          placement: { x: 0.4, y: 0.4, width: 0.2, height: 0.1, rotation: 0 },
        },
        layerId: null,
      })
    ).data as unknown as { layerId: string; stepId: string };
    for (const id of [layerId, stepId]) {
      const { text } = await call('render_photo', {
        photoId: null,
        longestSide: null,
        region: id,
      });
      expect(JSON.parse(text).region).toEqual({
        x: 0.36,
        y: 0.38,
        width: 0.28,
        height: 0.14,
      });
    }
    const none = await call('render_photo', {
      photoId: null,
      longestSide: null,
      region: 'nope',
    });
    expect(none.text).toContain('not drawn in a box');
  });

  test('says so when no photo is open', async () => {
    const { call } = await connect(createMemoryWindow([]));
    const { result, text } = await call('get_photo', {
      photoId: null,
      detail: null,
    });
    expect(result.isError).toBe(true);
    expect(text).toContain('No photo is open');
  });
});

describe('shapes as paths', () => {
  /** A shape on a layer of its own; returns its stepId. */
  async function shape(
    call: Awaited<ReturnType<typeof connect>>['call'],
    values: JsonObject,
  ) {
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values,
      layerId: null,
    });
    return added.data.stepId as string;
  }

  test('turns a shape into a path that draws the same', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const id = await shape(call, { shape: 'star', fill: '#ff0000' });
    const made = await call('layer', {
      photoId: null,
      id,
      action: 'to_path',
      name: null,
      strength: null,
      with: null,
    });
    expect(made.data).toMatchObject({ changed: true, did: 'Convert to path' });
    expect(toolsOf(window)).toEqual([BOARD_TOOL, 'layer:path']);
    const step = window.committed.get('beach.jpg')?.steps[1];
    expect(step?.id).toBe(made.data.pathId);
    expect(step?.values).toMatchObject({ fill: '#ff0000' });
    // A star's ten corners.
    expect(
      (step?.values.path as { points: unknown[] }[] | undefined)?.[0]?.points,
    ).toHaveLength(10);
    const again = await call('layer', {
      photoId: null,
      id: made.data.pathId,
      action: 'to_path',
      name: null,
      strength: null,
      with: null,
    });
    expect(again.result.isError).toBe(true);
    expect(again.text).toContain('works on a shape or text step');
  });

  test('combines shapes into one path, proposed as one change', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'propose');
    const square = await shape(call, {
      shape: 'rect',
      fill: '#00ff00',
      placement: { x: 0.1, y: 0.1, width: 0.3, height: 0.4, rotation: 0 },
    });
    const circle = await shape(call, {
      shape: 'ellipse',
      placement: { x: 0.2, y: 0.1, width: 0.3, height: 0.4, rotation: 0 },
    });
    const combined = await call('combine_shapes', {
      photoId: null,
      ids: [circle, square],
      op: 'unite',
    });
    expect(combined.data).toMatchObject({
      changed: true,
      proposed: true,
      did: 'Unite shapes',
    });
    expect(toolsOf(window)).toEqual([BOARD_TOOL, 'layer:path']);
    const step = window.drafts.get('beach.jpg')?.steps[1];
    expect(step?.values.fill).toBe('#00ff00');
    expect(step?.values.placement).toMatchObject({
      x: 0.1,
      width: expect.closeTo(0.4, 3),
    });
  });

  test('says when there is not enough to combine, or nothing would be left', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const one = await shape(call, {
      placement: { x: 0, y: 0, width: 0.1, height: 0.1, rotation: 0 },
    });
    const line = await shape(call, { shape: 'line' });
    const few = await call('combine_shapes', {
      photoId: null,
      ids: [one, line],
      op: 'unite',
    });
    expect(few.result.isError).toBe(true);
    expect(few.text).toContain('two or more filled shapes');
    const two = await shape(call, {
      placement: { x: 0.5, y: 0.5, width: 0.1, height: 0.1, rotation: 0 },
    });
    const apart = await call('combine_shapes', {
      photoId: null,
      ids: [one, two],
      op: 'intersect',
    });
    expect(apart.data).toMatchObject({ changed: false });
  });
});
