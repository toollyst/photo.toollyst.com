import {
  type Caller,
  DirectorClient,
  DirectorServer,
  EDIT_META,
  type JsonObject,
  type Mode,
  scopesFor,
  undescribedFields,
} from '@photo/director-mcp';
import { BOARD_TOOL } from '@photo/doc';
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
});

describe('editing as a proposal', () => {
  test('adds an element with values, and the next call reads it', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { data, result } = await call('add_layer', {
      photoId: null,
      toolId: 'layer:adjust',
      values: { brightness: 20 },
      layerId: null,
    });
    expect(data).toMatchObject({
      changed: true,
      proposed: true,
      photoId: 'beach.jpg',
      stepId: expect.any(String),
      added: [{ toolId: 'layer:adjust', summary: expect.any(String) }],
    });
    expect(result._meta?.[EDIT_META]).toMatchObject({ photoId: 'beach.jpg' });
    // Drafted, not committed.
    expect(window.committed.get('beach.jpg')?.steps).toEqual([]);
    const photo = (
      await call('get_photo', { photoId: 'beach.jpg', detail: null })
    ).data;
    expect(photo.proposed).toBe(true);
    expect(photo.layers).toMatchObject([{ toolId: 'layer:adjust' }]);
  });

  test('says what does not fit, by field', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { result, text } = await call('add_layer', {
      photoId: null,
      toolId: 'layer:adjust',
      values: { brightness: 500, sparkle: 1 },
      layerId: null,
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
    expect(wrong.text).toContain('help("elements")');
  });

  test('puts an effect on a layer when asked: it changes only what is on it', async () => {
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
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:blur',
        values: null,
        layerId: text.layerId,
      })
    ).data;
    const steps = window.drafts.get('beach.jpg')?.steps ?? [];
    expect(steps.find((step) => step.id === blur.stepId)?.groupId).toBe(
      text.layerId,
    );
    const wrong = await call('add_layer', {
      photoId: null,
      toolId: 'layer:blur',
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
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:adjust',
        values: null,
        layerId: null,
      })
    ).data as unknown as { stepId: string };
    const b = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:blur',
        values: null,
        layerId: null,
      })
    ).data as unknown as { stepId: string };
    expect(toolsOf(window)).toEqual(['layer:adjust', 'layer:blur']);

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
    expect(toolsOf(window)).toEqual(['layer:blur', 'layer:adjust']);

    await call('set_hidden', { photoId: null, id: b.stepId, hidden: true });
    const photo = (await call('get_photo', { photoId: null, detail: null }))
      .data;
    expect(photo.layers).toMatchObject([{ hidden: true }, {}]);
    expect((photo.layers as object[])[1]).not.toHaveProperty('hidden');

    await call('remove', { photoId: null, id: b.stepId });
    expect(toolsOf(window)).toEqual(['layer:adjust']);
    const gone = await call('remove', { photoId: null, id: b.stepId });
    expect(gone.result.isError).toBe(true);
  });

  test('sets any prop of a step’s layer by path, with its fields in one change', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const { stepId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:blur',
        values: null,
        layerId: null,
      })
    ).data as unknown as { stepId: string };
    const taken = window.taken.length;
    const set = (
      await call('set_values', {
        photoId: null,
        stepId,
        values: { radius: 5 },
        props: { 'layer.opacity': 40, 'layer.blend': 'multiply' },
      })
    ).data;
    // An element's props are its fields: they are said back as set.
    expect(set.edited).toMatchObject([
      { stepId, set: { radius: 5, opacity: 40, blend: 'multiply' } },
    ]);
    expect(window.taken.length).toBe(taken + 1);
    const wrong = await call('set_values', {
      photoId: null,
      stepId,
      values: null,
      props: { 'layer.sparkle': 1, 'nope.opacity': 1, 'layer.opacity': 500 },
    });
    expect(wrong.result.isError).toBe(true);
    expect(wrong.text).toContain('- layer.sparkle: not a prop');
    expect(wrong.text).toContain('- nope.opacity: not a prop');
    expect(wrong.text).toContain('- layer.opacity:');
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
    const look = await call('add_layer', {
      photoId: null,
      toolId: 'layer:lut',
      values: { lut: { name: 'Same', cube } },
      layerId: null,
    });
    expect(look.result.isError).toBeFalsy();
    // The table is named, never spelled out; it goes to the window with
    // the edit, as the asset the step names (RT-97).
    expect(look.text.length).toBeLessThan(600);
    const lutStep = window.committed
      .get('beach.jpg')
      ?.steps.find((step) => step.toolId === 'layer:lut');
    const asset = (lutStep?.values.lut as { asset?: string } | undefined)
      ?.asset;
    expect(asset && window.assets.get(asset)).toBeInstanceOf(Blob);
    const read = (await call('get_photo', { photoId: null, detail: 'layers' }))
      .text;
    expect(read).toContain('"lut":{"name":"Same"}');
  });

  test('groups steps onto one layer', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const ids: string[] = [];
    for (const toolId of ['layer:adjust', 'layer:blur']) {
      const { data } = await call('add_layer', {
        photoId: null,
        toolId,
        values: null,
        layerId: null,
      });
      ids.push(data.stepId as string);
    }
    const { data } = await call('group_into_layer', {
      photoId: null,
      stepIds: ids,
      name: 'Look',
      layerId: null,
    });
    expect(data.layerId).toEqual(expect.any(String));
    expect(toolsOf(window)).toEqual([BOARD_TOOL, 'layer:adjust', 'layer:blur']);
  });

  test('puts layers in layers, and moves things into and out of them', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'auto');
    const add = async (toolId: string, layerId: string | null = null) =>
      (
        await call('add_layer', {
          photoId: null,
          toolId,
          values: null,
          layerId,
        })
      ).data;
    const text = await add('layer:text');
    const outer = text.layerId as string;
    const shape = await add('layer:shape', outer);
    // The shape on a layer of its own inside the text's layer.
    const grouped = await call('group_into_layer', {
      photoId: null,
      stepIds: [shape.stepId as string],
      name: 'Inner',
      layerId: null,
    });
    const inner = grouped.data.layerId as string;
    expect(grouped.text).toContain(`"in":"${outer}"`);
    const read = await call('get_photo', { photoId: null, detail: null });
    const [layer] = read.data.layers as {
      groupId: string;
      contains: { groupId?: string; name?: string }[];
    }[];
    expect(layer.groupId).toBe(outer);
    expect(layer.contains.map((each) => each.name ?? null)).toEqual([
      null,
      'Inner',
    ]);
    // An empty layer in the inner one, then the inner one out of every layer.
    const empty = await add('layer:board', inner);
    expect(empty.layerId).toEqual(expect.any(String));
    const out = await call('move_into_layer', {
      photoId: null,
      id: inner,
      layerId: null,
    });
    expect(out.result.isError).toBeFalsy();
    const after = window.committed.get('beach.jpg');
    expect(after?.groups[inner].parent).toBeUndefined();
    expect(after?.groups[empty.layerId as string].parent).toBe(inner);
    // Not into itself.
    const loop = await call('move_into_layer', {
      photoId: null,
      id: inner,
      layerId: empty.layerId as string,
    });
    expect(loop.data.changed).toBe(false);
  });
});

describe('the rest of what a layer’s menu does', () => {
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

  test('locks a part, links and resets, and says why a locked one stays', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { textId } = await layered(call);
    const shape = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:shape',
        name: null,
        layerId: null,
        index: null,
        values: {
          placement: { x: 0.1, y: 0.1, width: 0.2, height: 0.2, rotation: 30 },
        },
      })
    ).data.stepId as string;
    const menu = (args: object) =>
      call('layer', { photoId: null, name: null, with: null, ...args });
    const line = async (id: string) =>
      JSON.stringify(
        (await call('get_photo', { photoId: null, detail: id })).data,
      );
    await menu({ id: shape, action: 'lock', name: 'place' });
    expect(await line(shape)).toContain('"lockedParts":["place"]');
    const moved = await call('set_values', {
      photoId: null,
      stepId: shape,
      values: null,
      props: {
        'layer.placement': {
          x: 0.5,
          y: 0.1,
          width: 0.2,
          height: 0.2,
          rotation: 0,
        },
      },
    });
    expect(moved.data).toMatchObject({ changed: false });
    expect(String(moved.data.note)).toMatch(/Locked \(place\).*unlock/);
    await menu({ id: shape, action: 'unlock', name: 'place' });
    expect(await line(shape)).not.toContain('lockedParts');
    const reset = await menu({ id: shape, action: 'reset_transform' });
    expect(reset.data.changed).toBe(true);
    await menu({ id: shape, action: 'link', with: [textId] });
    expect(await line(shape)).toContain('linkedWith');
    await menu({ id: shape, action: 'unlink' });
    expect(await line(shape)).not.toContain('linkedWith');
    const wrong = await menu({ id: shape, action: 'lock', name: 'color' });
    expect(wrong.result.isError).toBe(true);
  });

  test('copies a layer onto another photo as it is, the one it is of as it was', async () => {
    const window = createMemoryWindow(['beach.jpg', 'sky.jpg']);
    const { call } = await connect(window);
    const { layerId } = await layered(call);
    const of = (name: string) => {
      const photo = window.drafts.get(name) ?? window.committed.get(name);
      if (!photo) throw new Error(name);
      return photo;
    };
    const before = of('beach.jpg').steps;
    const copied = await call('layer', {
      photoId: null,
      id: layerId,
      action: 'copy_to',
      with: ['sky.jpg'],
      name: null,
    });
    expect(copied.data).toMatchObject({ changed: true, photoId: 'sky.jpg' });
    const on = of('sky.jpg');
    expect(on.groups[String(copied.data.copyId)]?.board).toBe(true);
    expect(on.steps.map(({ toolId }) => toolId)).toEqual([
      BOARD_TOOL,
      'layer:text',
      'layer:shape',
    ]);
    expect(on.steps[1].values).toEqual(before[1].values);
    expect(of('beach.jpg').steps).toBe(before);
  });

  test('duplicates a layer and gives the copy’s id, renames and ungroups it', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { layerId } = await layered(call);
    const act = (args: object) =>
      call('layer', {
        photoId: null,
        name: null,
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
    // A thing among others is named too, not only a layer.
    expect(onStep.data.edited).toMatchObject([{ name: 'x' }]);
    const marked = await act({
      id: copy.copyId,
      action: 'mark',
      name: 'pink',
    });
    expect(marked.result.isError).toBe(true);
  });

  test('merges layers, rasterizes one and stamps the photo into Pixels layers', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    const { layerId, textId } = await layered(call);
    const act = (args: object) =>
      call('layer', {
        photoId: null,
        name: null,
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
    await call('add_layer', {
      photoId: 'a.jpg',
      toolId: 'layer:blur',
      values: null,
      layerId: null,
    });
    const { data } = await call('copy_to_all_photos', { photoId: 'a.jpg' });
    expect(
      (data.photos as { photoId: string }[]).map((p) => p.photoId),
    ).toEqual(['b.jpg', 'c.jpg']);
    expect(toolsOf(window, 'b.jpg')).toEqual(['layer:blur']);
    expect(toolsOf(window, 'c.jpg')).toEqual(['layer:blur']);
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
    await auto.call('add_layer', {
      photoId: null,
      toolId: 'layer:blur',
      values: null,
      layerId: null,
    });
    expect(toolsOf(window)).toEqual(['layer:blur']);
    const undone = (await auto.call('undo', { photoId: null, redo: false }))
      .data;
    expect(undone).toMatchObject({ changed: true });
    expect(toolsOf(window)).toEqual([]);
    await auto.call('undo', { photoId: null, redo: true });
    expect(toolsOf(window)).toEqual(['layer:blur']);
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
    // The shapes' boxes (a layer's own placement is the whole picture).
    const xs = (window.committed.get('beach.jpg')?.steps ?? []).flatMap(
      (step) => {
        const placement = step.values.placement as { x: number } | undefined;
        return placement && step.toolId !== 'layer:board' ? [placement.x] : [];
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
      plane: null,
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
      plane: null,
    });
    expect(refused.result.isError).toBe(true);
    expect(refused.text).toContain('Pixels layer or layer');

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
      plane: null,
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
      plane: null,
    });
    expect(crossed.result.isError).toBe(true);
    await call('undo', { photoId: 'beach.jpg', redo: false });
    expect(await layers(call)).not.toContain('"corners"');
  });

  test('bends shapes with puppet pins as one, and takes them off', async () => {
    const window = createMemoryWindow(['beach.jpg']);
    const { call } = await connect(window, 'auto');
    const shape = (
      await call('add_layer', {
        photoId: 'beach.jpg',
        toolId: 'layer:shape',
        values: {
          placement: { x: 0.2, y: 0.3, width: 0.4, height: 0.4, rotation: 0 },
        },
        layerId: null,
      })
    ).data.stepId as string;
    const reshape = (pins: JsonObject) =>
      call('reshape', {
        photoId: 'beach.jpg',
        ids: [shape],
        flip: null,
        skew: null,
        corners: null,
        warp: null,
        plane: null,
        pins,
      });
    const bent = await reshape({
      pins: [
        { from: [0.2, 0.5], to: [0.2, 0.5] },
        { from: [0.6, 0.5], to: [0.6, 0.3] },
      ],
      mode: null,
    });
    expect(bent.data).toMatchObject({ changed: true, did: 'Puppet warp' });
    const values = await layers(call);
    expect(values).toContain('"warp":"puppet"');
    expect(values).toContain('"warpPins":"2 strokes"');
    const off = await reshape({ pins: [], mode: null });
    expect(off.data).toMatchObject({ did: 'Release puppet warp' });
    expect(await layers(call)).not.toContain('"warp":"puppet"');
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
    // With no layer said, the one there: under what corrects the photo.
    const held = await call('liquify', {
      photoId: null,
      stepId: null,
      strokes: [
        { ...stroke, mode: 'freeze', soft: 20 },
        { ...stroke, mode: 'push-left' },
      ],
    });
    expect(held.data.stepId).toBe(stepId);
    expect(await layers(call)).toContain('"summary":"4 strokes"');
    const wrong = await call('liquify', {
      photoId: null,
      stepId: 'nothing',
      strokes: [stroke],
    });
    expect(wrong.result.isError).toBe(true);
  });
});
describe('set_values on a bent picture (RT-28)', () => {
  test('a box moved keeps its bend; another picture comes in unbent', async () => {
    const window = createMemoryWindow(['beach.jpg', 'logo.png', 'sky.jpg']);
    const { call } = await connect(window, 'auto');
    const image = (
      await call('add_layer', {
        photoId: 'beach.jpg',
        toolId: 'layer:image',
        values: { photos: ['logo.png'], fit: 'stretch' },
        layerId: null,
      })
    ).data.stepId as string;
    const placement = async () =>
      (
        (await call('get_photo', { photoId: 'beach.jpg', detail: image }))
          .data as unknown as { values: { placement: Record<string, unknown> } }
      ).values.placement;
    await call('reshape', {
      photoId: 'beach.jpg',
      ids: [image],
      flip: 'horizontal',
      skew: null,
      corners: [0.3, 0.3, 0.7, 0.3, 0.8, 0.7, 0.2, 0.7],
      warp: null,
      plane: null,
    });
    expect((await placement()).corners).toBeDefined();
    // The same picture moved keeps its perspective (reshape sets it).
    await call('set_values', {
      photoId: 'beach.jpg',
      stepId: image,
      values: {
        placement: { x: 0.2, y: 0.2, width: 0.6, height: 0.4, rotation: 0 },
      },
    });
    expect((await placement()).corners).toBeDefined();
    // Another picture: its box comes without the old one's perspective,
    // still mirrored.
    await call('set_values', {
      photoId: 'beach.jpg',
      stepId: image,
      values: {
        photos: ['sky.jpg'],
        placement: { x: 0.1, y: 0.1, width: 0.5, height: 0.5, rotation: 0 },
      },
    });
    const swapped = await placement();
    expect(swapped.corners).toBeUndefined();
    expect(swapped.flipX).toBe(true);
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
        pages: null,
        gap: null,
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
      pages: null,
      gap: null,
    });
    expect(huge.text).toContain('width');
    const color = await call('new_canvas', {
      width: 10,
      height: 10,
      background: 'blue',
      name: null,
      pages: null,
      gap: null,
    });
    expect(color.result.isError).toBe(true);
  });

  test('starts a document of pages, adds, changes and lists them, and sizes the canvas', async () => {
    const window = createMemoryWindow([]);
    const { call } = await connect(window, 'auto');
    const made = (
      await call('new_canvas', {
        width: 300,
        height: 200,
        background: '#ffffff',
        name: 'Cards',
        pages: 2,
        gap: 50,
      })
    ).data;
    expect(made).toMatchObject({ width: 650, height: 200 });
    expect(made.artboards).toEqual([
      expect.objectContaining({ name: 'Artboard 1', box: [0, 0, 0.4615, 1] }),
      expect.objectContaining({ name: 'Artboard 2', x: 350 }),
    ]);
    const args = {
      photoId: null,
      which: null,
      name: null,
      rect: null,
      art: null,
    };
    const added = await call('artboards', {
      ...args,
      action: 'add',
      name: 'Back',
      gap: null,
    });
    expect(added.data.canvas).toEqual({ width: 1050, height: 200 });
    await call('artboards', {
      ...args,
      action: 'change',
      which: 0,
      name: 'Front',
      gap: null,
    });
    const listed = await call('artboards', {
      ...args,
      action: 'list',
      gap: null,
    });
    expect(
      (listed.data.artboards as { name: string }[]).map((page) => page.name),
    ).toEqual(['Front', 'Artboard 2', 'Back']);
    const sized = await call('canvas_size', {
      photoId: null,
      width: 1050,
      height: 400,
      anchor: 'bottom',
      color: null,
      fill: null,
      reveal: null,
    });
    expect(sized.data.canvas).toEqual({ width: 1050, height: 400 });
    // The pages moved down with the picture.
    expect(
      (sized.data.artboards as { y: number }[]).map((page) => page.y),
    ).toEqual([200, 200, 200]);
    const photo = (await call('get_photo', { photoId: null, detail: null }))
      .data;
    expect(photo.artboards).toHaveLength(3);
    // Content-aware: the new space filled from the picture, one more layer.
    const expanded = await call('canvas_size', {
      photoId: null,
      width: 1200,
      height: 400,
      anchor: null,
      color: null,
      fill: 'texture',
      reveal: null,
    });
    expect(expanded.data.canvas).toEqual({ width: 1200, height: 400 });
    expect(
      (expanded.data.added as { toolId: string }[]).map((each) => each.toolId),
    ).toContain('layer:inpaint');
  });

  test('Reveal All past a canvas’s largest says what every layer needed', async () => {
    const window = createMemoryWindow();
    window.canvases.set('beach.jpg', {
      width: 6000,
      height: 1200,
      color: '#808080',
    });
    const { call } = await connect(window, 'auto');
    // A shape from the middle to 4 photo widths past it: 27,000 px across.
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        shape: 'rect',
        placement: { x: 0.5, y: 0.1, width: 4, height: 0.5, rotation: 0 },
      },
      layerId: null,
    });
    const revealed = await call('canvas_size', {
      photoId: null,
      width: null,
      height: null,
      anchor: null,
      color: null,
      fill: null,
      reveal: true,
    });
    expect(revealed.data.canvas).toEqual({ width: 16384, height: 1200 });
    expect(revealed.data.smaller).toBe(
      'Asked 27000 × 1200 px: the canvas is 16384 × 1200 px, as large as one is yet.',
    );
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

  test('says when a file opened smaller than it is, and get_photo keeps saying', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window);
    // 30,000 px: past the 16,384 a canvas holds yet.
    const opened = (
      await call('open_image', {
        name: 'huge-pano.png',
        mimeType: 'image/png',
        data: 'iVBORw0KGgo=',
        photoId: null,
      })
    ).data;
    expect(opened.photoId).toBe('huge-pano.png');
    expect(opened.openedSmaller).toContain('30000 × 20000');
    expect(opened.openedSmaller).toContain('16384 × 10923');
    const read = (await call('get_photo', { photoId: 'huge-pano.png' })).data;
    expect(read).toMatchObject({ width: 16384, height: 10923 });
    expect(read.openedSmaller).toContain('30000 × 20000');
    // A photo at its size says nothing.
    const small = (await call('get_photo', { photoId: 'beach.jpg' })).data;
    expect(small.openedSmaller).toBeUndefined();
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
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:blur',
      values: null,
      layerId: null,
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

  test('at 8, 16 or 32 bits a sample, the output layer’s depths', async () => {
    const window = createMemoryWindow();
    const { call } = await connect(window, 'ask');
    for (const bits of [8, 16, 32]) {
      const { result } = await call('export', {
        photoId: null,
        saveFor: 'original',
        format: null,
        bits,
      });
      expect(result.isError).toBeFalsy();
    }
    const wrong = await call('export', {
      photoId: null,
      saveFor: 'original',
      format: null,
      bits: 24,
    });
    expect(wrong.result.isError).toBe(true);
    expect(window.exported.map((each) => each.bits)).toEqual([8, 16, 32]);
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
          async importFolder(_context, path, subfolders, options) {
            asked.push(
              `import ${path} ${subfolders} ${JSON.stringify(options)}`,
            );
            return {
              folder: '/Users/me/Trip',
              imported: [{ workId: 'w1', name: 'a.jpg' }],
              duplicates: ['b.jpg'],
              failed: [],
            };
          },
          async saveFile(_context, photoId, path, saveFor, format, bits) {
            asked.push(
              `save ${photoId} ${path} ${saveFor} ${format}${bits ? ` ${bits} bits` : ''}`,
            );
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
    await client.callTool('save_file', {
      photoId: null,
      path: '~/out.tif',
      saveFor: 'original',
      format: null,
      bits: 16,
    });
    const refusedBits = await client.callTool('save_file', {
      photoId: null,
      path: '~/out.tif',
      saveFor: 'original',
      format: null,
      bits: 12,
    });
    expect(refusedBits.isError).toBe(true);
    const imported = await client.callTool('import_folder', {
      path: '~/Trip',
      subfolders: null,
      preset: 'Warm',
      amount: null,
      addKeywords: ['trip'],
      creator: null,
      copyright: null,
      rating: null,
      duplicates: null,
    });
    expect(imported.structuredContent).toEqual({
      folder: '/Users/me/Trip',
      imported: [{ workId: 'w1', name: 'a.jpg' }],
      duplicates: ['b.jpg'],
    });
    expect(asked).toEqual([
      'open ~/a.jpg',
      'open /outside/b.jpg',
      'save beach.jpg ~/out.jpg small null',
      'save beach.jpg ~/out.svg original svg',
      'save beach.jpg ~/out.tif original null 16 bits',
      'import ~/Trip true {"preset":"Warm","info":{"addKeywords":["trip"]}}',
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
      await call('add_layer', {
        photoId: 'b.jpg',
        toolId: 'layer:blur',
        values: null,
        layerId: null,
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
      await auto.call('add_layer', {
        photoId: null,
        toolId: 'layer:blur',
        values: null,
        layerId: null,
      })
    ).data;
    expect(done.proposed).toBe(false);
    expect(window.committed.get('beach.jpg')?.steps).toHaveLength(1);

    const ask = await connect(window, 'ask');
    const refused = await ask.call('add_layer', {
      photoId: null,
      toolId: 'layer:blur',
      values: null,
      layerId: null,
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

describe('Camera RAW', () => {
  test('develops a RAW photo from its camera data, first of all, and changes that layer again', async () => {
    const window = createMemoryWindow();
    window.raws.add('beach.jpg');
    const { call } = await connect(window);
    const first = await call('add_layer', {
      photoId: null,
      toolId: 'layer:raw',
      values: { exposure: -1 },
      layerId: null,
    });
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:raw',
      values: { temperature: 20 },
      layerId: null,
    });
    const steps = (
      window.drafts.get('beach.jpg') ?? window.committed.get('beach.jpg')
    )?.steps;
    expect(steps?.filter((step) => step.toolId === 'layer:raw')).toHaveLength(
      1,
    );
    expect(steps?.[0]).toMatchObject({
      id: first.data.stepId,
      toolId: 'layer:raw',
      values: { linear: 'camera-beach.jpg', exposure: -1, temperature: 20 },
    });
  });

  test('goes to others in the light set on it, its camera data staying', async () => {
    const window = createMemoryWindow(['a.arw', 'b.jpg']);
    window.raws.add('a.arw');
    const { call } = await connect(window, 'auto');
    await call('add_layer', {
      photoId: 'a.arw',
      toolId: 'layer:raw',
      values: { exposure: -1, tint: 5 },
      layerId: null,
    });
    await call('add_layer', {
      photoId: 'a.arw',
      toolId: 'layer:adjust',
      values: { contrast: 10 },
      layerId: null,
    });
    const every = await call('copy_to_all_photos', { photoId: 'a.arw' });
    expect(every.data.notCopied).toBeUndefined();
    expect(window.committed.get('b.jpg')?.steps[0].values).toMatchObject({
      exposure: -20,
      tint: 5,
      contrast: 10,
    });
    expect(toolsOf(window, 'b.jpg')).toEqual(['layer:adjust']);
    const tone = await call('copy_to_all_photos', {
      photoId: 'a.arw',
      only: ['tone'],
    });
    expect(tone.data.notCopied).toBeUndefined();
    const kept = await call('copy_to_all_photos', {
      photoId: 'a.arw',
      only: ['white-balance'],
      action: 'save_preset',
      preset: { name: 'Mine' },
    });
    expect(kept.data.notCopied).toBeUndefined();
    // Its faces are where they are on it: that stays, and is said.
    const { data } = await call('add_layer', {
      photoId: 'a.arw',
      toolId: 'layer:face',
      values: {},
      layerId: null,
    });
    const on = await call('copy_to_all_photos', {
      photoId: 'a.arw',
      only: ['effects'],
      action: 'auto_sync_on',
    });
    expect(on.data.notCopied).toEqual([
      {
        stepId: data.stepId,
        toolId: 'layer:face',
        why: expect.stringContaining('faces'),
      },
    ]);
  });
});
