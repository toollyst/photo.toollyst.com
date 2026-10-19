// What an agent can do, all of it, through the small surface
// (docs/desktop-strategy.md §1, item 2): "complete control, and short as a
// result". The listed tools are a few; everything else is a method of
// run's `photo` and is described by help. This file holds both ends:
//
// - CAPABILITIES: what an agent could do on 2026-10-08, tool by tool, with
//   the choices each offers. None may be lost, unless the screen it moved
//   is gone (release 1's studio has no docked windows, Start or Samples
//   page: set_window went, and show takes Home).
// - The sweeps: every tool any provider has, every tool of the catalogue,
//   every engine layer and prop, every element, recipe and ready-made layer
//   is reachable and described. A tool or layer added later joins by
//   itself, and fails here if it can't be reached.

import {
  type JsonObject,
  jsonResult,
  type Mode,
  type Provider,
  tool,
} from '@photo/director-mcp';
import {
  getLayerSpec,
  layerSchema,
  layerSpecs,
  MASK_PROPS,
  STYLE_PROPS,
} from '@photo/engine';
import {
  tools as catalogue,
  getTool,
  labTools,
  layerMenu,
  layerPresets,
  listedTools,
  presets,
} from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';

import { propInput, toolFields } from '../src';
import { createMemoryWindow, type MemoryWindow } from '../testing';
import { connectAgent } from './connect';

/**
 * An agent of the window as served (by default changing photos directly),
 * whose scripts throw what fails and give back what they did.
 */
async function connect(
  window: MemoryWindow,
  {
    desktop = false,
    mode = 'auto',
    more = [],
  }: { desktop?: boolean; mode?: Mode; more?: Provider[] } = {},
) {
  const agent = await connectAgent(window, mode, { desktop, more });
  const run = async (code: string) => {
    const { result, data } = await agent.run(code, 60);
    if (result.isError) throw new Error(String(data.error));
    return data as JsonObject;
  };
  return { ...agent, run };
}

/** `add_layer` → `addLayer`. */
const camel = (name: string) =>
  name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

/**
 * Everything an agent could do on 2026-10-08, by tool, with the choices
 * (actions, formats, ways) its help must still name. A tool's behaviour is
 * tested in providers.test.ts; here, that each is still there to reach.
 */
const CAPABILITIES: {
  what: string;
  tool: string;
  names?: string[];
  desktop?: boolean;
}[] = [
  { what: 'see the open photos', tool: 'list_photos' },
  {
    what: 'read a photo’s steps, at any detail',
    tool: 'get_photo',
    names: ['detail'],
  },
  {
    what: 'list the catalogue by category',
    tool: 'list_tools',
    names: ['category'],
  },
  { what: 'read a tool’s JSON Schema', tool: 'get_tool', names: ['toolId'] },
  { what: 'list the recipes', tool: 'list_recipes' },
  {
    what: 'add a tool, to the picture or on a layer',
    tool: 'add_tool',
    names: ['toolId', 'values', 'layerId'],
  },
  {
    what: 'add any engine layer, on a layer or alone',
    tool: 'add_layer',
    names: ['toolId', 'values', 'layerId'],
  },
  {
    what: 'add a ready-made layer',
    tool: 'add_ready_made',
    names: ['presetId'],
  },
  { what: 'apply a recipe', tool: 'apply_recipe', names: ['recipeId'] },
  {
    what: 'set any field, and any prop of a step’s layers',
    tool: 'set_values',
    names: ['values', 'props'],
  },
  {
    what: 'set a layer’s style: shadows, glows, stroke, color overlay',
    tool: 'set_values',
    names: ['help("styles")'],
  },
  { what: 'hide and show', tool: 'set_hidden', names: ['hidden'] },
  { what: 'remove', tool: 'remove' },
  { what: 'move up and down', tool: 'move', names: ['"up"', '"down"'] },
  {
    what: 'put steps on one layer',
    tool: 'group_into_layer',
    names: ['stepIds'],
  },
  {
    what: 'what the Layers window does to one step or group',
    tool: 'layer',
    names: [
      '"lock"',
      '"unlock"',
      '"duplicate"',
      '"ungroup"',
      '"rename"',
      '"strength"',
      '"to_path"',
      '"merge"',
      '"rasterize"',
      '"stamp"',
    ],
  },
  { what: 'use a photo’s layers on all photos', tool: 'copy_to_all_photos' },
  { what: 'undo and redo', tool: 'undo', names: ['redo'] },
  {
    what: 'align and distribute',
    tool: 'align',
    names: [
      '"left"',
      '"center"',
      '"right"',
      '"top"',
      '"middle"',
      '"bottom"',
      '"distribute-horizontal"',
      '"distribute-vertical"',
    ],
  },
  {
    what: 'combine shapes',
    tool: 'combine_shapes',
    names: ['"unite"', '"subtract"', '"intersect"', '"exclude"'],
  },
  {
    what: 'move, scale and turn several together',
    tool: 'transform',
    names: ['to', 'by', 'scale', 'rotate'],
  },
  {
    what: 'lay several out in a grid, a row, a column or a circle, or center them',
    tool: 'arrange',
    names: [
      '"grid"',
      '"row"',
      '"column"',
      '"circle"',
      '"center"',
      'within',
      'gap',
    ],
  },
  {
    what: 'flip, skew, perspective and warp',
    tool: 'reshape',
    names: ['flip', 'skew', 'corners', 'warp'],
  },
  {
    what: 'liquify',
    tool: 'liquify',
    names: ['"push"', '"bloat"', '"pucker"', '"twirl"', '"restore"', 'stepId'],
  },
  {
    what: 'find the faces',
    tool: 'get_scene',
    names: ['photoId'],
  },
  {
    what: 'reshape a face, smooth its skin',
    tool: 'reshape_face',
    names: [
      'face',
      'set',
      'by',
      'width',
      'jawline',
      'chin',
      'forehead',
      'head',
      'eyeSize',
      'eyeDistance',
      'smile',
      'mouthWidth',
      'skin',
      'texture',
    ],
  },
  {
    what: 'make an ID photo around a face, to a document’s rules',
    tool: 'id_photo',
    names: [
      'face',
      'spec',
      'maxKB',
      'background',
      '"35x45"',
      '"30x40"',
      '"2x2in"',
      '"jp-35x45"',
      '"fr-35x45"',
      '"33x48"',
      '"50x70"',
    ],
  },
  { what: 'see the on-device models', tool: 'models' },
  {
    what: 'download, update or remove a model',
    tool: 'manage_model',
    names: ['item', '"download"', '"update"', '"remove"'],
  },
  {
    what: 'trace a picture into vector shapes (Image Trace)',
    tool: 'trace',
    names: ['"logo"', '"sketch"', '"photo"', 'colors', 'from'],
  },
  {
    what: 'edit a path’s points',
    tool: 'edit_path',
    names: [
      '"add_point"',
      '"delete_point"',
      '"cut"',
      '"join"',
      '"reverse"',
      '"close"',
      '"open"',
    ],
  },
  {
    what: 'select an area, and add to it, take from it or cross it',
    tool: 'select_area',
    names: [
      '"rect"',
      '"ellipse"',
      '"lasso"',
      '"subject"',
      '"color"',
      '"layer"',
      '"all"',
      '"add"',
      '"subtract"',
      '"intersect"',
    ],
  },
  {
    what: 'change the selection and use it',
    tool: 'selection',
    names: [
      '"feather"',
      '"invert"',
      '"deselect"',
      '"mask"',
      '"fill"',
      '"delete"',
      '"copy"',
    ],
  },
  { what: 'clipping masks', tool: 'clip', names: ['by'] },
  {
    what: 'retouch: clone, heal, remove (model) or fill (texture), dodge and burn',
    tool: 'retouch',
    names: [
      '"clone"',
      '"heal"',
      '"spot"',
      '"remove"',
      '"fill"',
      '"dodge"',
      '"burn"',
      '"desaturate"',
      '"saturate"',
      'from',
      'box',
      'stepId',
    ],
  },
  { what: 'save layers as a recipe', tool: 'save_recipe', names: ['ids'] },
  {
    what: 'rename or remove a saved recipe',
    tool: 'recipe',
    names: ['"rename"', '"remove"'],
  },
  { what: 'a recipe’s link', tool: 'recipe_link' },
  {
    what: 'a blank canvas',
    tool: 'new_canvas',
    names: ['width', 'height', 'background'],
  },
  {
    what: 'open a picture brought along',
    tool: 'open_image',
    names: ['data', 'image/vnd.adobe.photoshop'],
  },
  { what: 'duplicate a photo', tool: 'duplicate_photo' },
  { what: 'rename a photo', tool: 'rename_photo' },
  {
    what: 'find a work edited before, by name or day',
    tool: 'list_recent',
    names: ['name', 'limit'],
  },
  { what: 'open a work edited before', tool: 'open_recent', names: ['workId'] },
  {
    what: 'look at a photo, or a part of it',
    tool: 'render_photo',
    names: ['longestSide', 'region'],
  },
  {
    what: 'the finished file, in every format and size',
    tool: 'export',
    names: [
      '"original"',
      '"instagram"',
      '"small"',
      '"svg"',
      '"pdf"',
      '"project"',
      '"psd"',
    ],
  },
  { what: 'check by numbers', tool: 'check' },
  { what: 'how the editor stands', tool: 'get_workspace' },
  { what: 'show a photo or Home', tool: 'show', names: ['"photo"', '"home"'] },
  {
    what: 'select a layer',
    tool: 'select',
    names: ['"output"', '"source"'],
  },
  { what: 'close a photo', tool: 'close_photo' },
  { what: 'look up anything', tool: 'help' },
  { what: 'many calls in one', tool: 'run' },
  { what: 'see the editor’s window', tool: 'capture_window', desktop: true },
  { what: 'open a file on the computer', tool: 'open_file', desktop: true },
  {
    what: 'save the finished file on the computer',
    tool: 'save_file',
    names: ['path', '"svg"', '"pdf"', '"project"', '"psd"'],
    desktop: true,
  },
];

describe('the listed tools', () => {
  test('are a few, small on the web and in the desktop app', async () => {
    const web = await connect(createMemoryWindow());
    const desktop = await connect(createMemoryWindow(), { desktop: true });
    const listed = {
      web: await web.client.listTools(),
      desktop: await desktop.client.listTools(),
    };
    expect(listed.desktop.map((each) => each.name)).toEqual([
      'list_photos',
      'get_photo',
      'render_photo',
      'export',
      'check',
      'capture_window',
      'run',
      'help',
    ]);
    // Was 36 tools in 36.5 KB (39 on the desktop) before help and run took the rest.
    expect(JSON.stringify(listed.web).length).toBeLessThan(7_500);
    expect(JSON.stringify(listed.desktop).length).toBeLessThan(8_000);
  });
});

describe('everything an agent could do', () => {
  test.each(CAPABILITIES.map((each) => [each.what, each] as const))(
    '%s: still callable, a method of run, described exactly by help',
    async (_what, capability) => {
      const { server, help } = await connect(createMemoryWindow(), {
        desktop: capability.desktop === true,
      });
      expect(
        server.tools().map((each) => each.name),
        capability.tool,
      ).toContain(capability.tool);
      if (capability.tool !== 'run') {
        expect(await help(null)).toContain(`  ${camel(capability.tool)}(`);
        const own = await help(capability.tool);
        expect(own).toContain(`photo.${camel(capability.tool)}(`);
        for (const name of capability.names ?? []) {
          expect(own, `${capability.tool} names ${name}`).toContain(name);
        }
      }
    },
  );
});

describe('every tool any provider has', () => {
  test('is a method of run and has help, listed or not', async () => {
    const { server, help } = await connect(createMemoryWindow(), {
      desktop: true,
    });
    const index = await help(null);
    for (const each of server.tools()) {
      if (each.name === 'run') continue;
      expect(index, each.name).toContain(`  ${camel(each.name)}(`);
      expect(await help(camel(each.name))).toContain(each.description);
    }
  });

  test('a tool added to any provider is called, found and described with nothing else changed', async () => {
    const later = tool({
      name: 'weave_shape',
      title: 'Weave into a shape',
      description: 'A tool another branch adds later, to show it plugs in.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          stepId: z.string().min(1).describe('Id of the step to weave.'),
          shapeId: z.string().min(1).nullable().describe('The shape.'),
        })
        .describe('What to weave, into what.'),
      run: async ({ stepId }) => jsonResult({ woven: stepId }),
    });
    const { client, help, run } = await connect(createMemoryWindow(), {
      more: [{ name: 'later', tools: [later] }],
    });
    expect((await client.listTools()).map((each) => each.name)).not.toContain(
      'weave_shape',
    );
    expect(await help(null)).toContain('weaveShape({ stepId, shapeId? })');
    expect(await help('weave')).toContain('method photo.weaveShape');
    expect(await help('weaveShape')).toContain('shapeId?: string — The shape.');
    const done = await run(`return await photo.weaveShape({ stepId: 'a' });`);
    expect(done.value).toEqual({ woven: 'a' });
    expect(done.changed).toEqual([
      expect.objectContaining({ tool: 'weave_shape' }),
    ]);
  });
});

describe('every tool of the catalogue and every engine layer', () => {
  test('every value of every tool and element can be set, except an asset’s pixels', () => {
    for (const each of [...catalogue, ...labTools]) {
      const settable = Object.keys(toolFields(each));
      const left = Object.keys(each.fields).filter(
        (key) => !settable.includes(key),
      );
      // Pixels come from merging or rasterizing: the layer tool's merge,
      // rasterize and stamp (above). A pixel mask comes from the selection
      // (selection's mask). A face's points come from the face model
      // (reshape_face).
      for (const key of left) {
        if (key === 'maskImage') continue;
        if (key === 'points' && each.id === 'layer:face') continue;
        expect(getTool(each.id)?.id, `${each.id}.${key}`).toBe('layer:bitmap');
      }
    }
    for (const kind of Object.keys(layerSpecs)) {
      const spec = getLayerSpec(kind);
      if (!spec) continue;
      for (const [key, prop] of Object.entries(layerSchema(spec))) {
        if (prop.type === 'asset' || prop.type === 'landmarks') continue;
        expect(propInput(prop), `${kind}.${key}`).not.toBeNull();
      }
    }
  });

  test('help gives every field of every tool and element', async () => {
    const { help } = await connect(createMemoryWindow());
    // Where a mask is and a layer's style: named on the page, said on
    // help("masks") and help("styles").
    const topics = {
      masks: await help('masks'),
      styles: await help('styles'),
    };
    const topicOf = (key: string) =>
      key !== 'mask' && key in MASK_PROPS
        ? 'masks'
        : key in STYLE_PROPS
          ? 'styles'
          : null;
    for (const each of [...catalogue, ...labTools]) {
      const said = await help(each.id);
      expect(said, each.id).toContain(`${each.id} — `);
      for (const key of Object.keys(toolFields(each))) {
        const topic = topicOf(key);
        if (topic) {
          expect(said, `${each.id}.${key}`).toMatch(
            new RegExp(`\\b${key}\\b[^\\n]*help\\("${topic}"\\)`),
          );
          expect(topics[topic], key).toContain(`  ${key}?: `);
        } else {
          expect(said, `${each.id}.${key}`).toContain(`  ${key}?: `);
        }
      }
    }
  });

  test('every tool goes on a photo through a script', async () => {
    const window = createMemoryWindow(['beach.jpg', 'logo.png']);
    const { run } = await connect(window);
    const ids = catalogue.map((each) => each.id);
    const done = await run(`
      const failed = [];
      for (const toolId of ${JSON.stringify(ids)}) {
        try { await photo.addTool({ toolId }); } catch (error) { failed.push(toolId + ': ' + error.message); }
      }
      return failed;
    `);
    expect(done.value).toEqual([]);
    expect(done.calls).toBe(ids.length);
  });

  test('every engine layer goes on a photo as an element', async () => {
    const window = createMemoryWindow(['beach.jpg', 'logo.png']);
    const { run } = await connect(window);
    const ids = labTools.map((each) => each.id);
    expect(ids).toHaveLength(Object.keys(layerSpecs).length);
    const done = await run(`
      const failed = [];
      for (const toolId of ${JSON.stringify(ids)}) {
        try { await photo.addLayer({ toolId }); } catch (error) { failed.push(toolId + ': ' + error.message); }
      }
      return failed;
    `);
    expect(done.value).toEqual([]);
  });

  test('every recipe and ready-made layer goes on through a script', async () => {
    const window = createMemoryWindow(['beach.jpg', 'logo.png']);
    const { run } = await connect(window);
    const done = await run(`
      const failed = [];
      for (const recipeId of ${JSON.stringify(presets.map((each) => each.id))}) {
        try { await photo.applyRecipe({ recipeId }); } catch (error) { failed.push(recipeId + ': ' + error.message); }
      }
      for (const presetId of ${JSON.stringify(layerPresets.map((each) => each.id))}) {
        try { await photo.addReadyMade({ presetId }); } catch (error) { failed.push(presetId + ': ' + error.message); }
      }
      return failed;
    `);
    expect(done.value).toEqual([]);
  });

  test('help lists the whole catalogue, and finds it by words', async () => {
    const window = createMemoryWindow(
      ['beach.jpg'],
      [{ id: 'mine', name: 'My look', steps: [{ toolId: 'invert-colors' }] }],
    );
    const { help } = await connect(window);
    const tools = await help('tools');
    for (const each of listedTools) expect(tools, each.id).toContain(each.id);
    const elements = await help('elements');
    for (const item of layerMenu.flatMap((group) => group.items)) {
      expect(elements, item.name).toContain(`${item.name} = ${item.toolId}`);
    }
    const layers = await help('layers');
    for (const kind of Object.keys(layerSpecs)) {
      expect(layers, kind).toContain(`layer:${kind} — `);
    }
    const readyMade = await help('ready-made');
    for (const each of layerPresets) expect(readyMade).toContain(each.id);
    const recipes = await help('recipes');
    for (const each of presets) expect(recipes).toContain(each.id);
    expect(recipes).toContain('mine — My look: invert-colors');
    expect(await help('instagram-post')).toContain('photo.applyRecipe');
    expect(await help('sale-badge')).toContain('photo.addReadyMade');
    expect(await help('effects')).toContain('blur-image — ');
    expect(await help('passport photo size')).toContain('tool passport-photo');
    expect(await help('zzz qqq')).toContain('Nothing is called');
  });
});

describe('a design from the listed tools alone', () => {
  test('a poster in one script: canvas, layers, a ready-made, align, a prop, a check', async () => {
    const window = createMemoryWindow([]);
    const { client, run } = await connect(window, { mode: 'propose' });
    const done = await run(`
      const { photoId } = await photo.newCanvas({ width: 1080, height: 1350, background: '#ffffff' });
      const title = await photo.addLayer({ photoId, toolId: 'layer:text', values: { text: 'Summer Sale', position: 'free' } });
      const star = await photo.addLayer({ photoId, toolId: 'layer:shape', values: { shape: 'star' } });
      await photo.addReadyMade({ photoId, presetId: 'sale-badge' });
      await photo.align({ photoId, ids: [title.stepId, star.stepId], how: 'center' });
      await photo.setValues({ photoId, stepId: star.layerId, values: { opacity: 80 } });
      const { findings } = await photo.check({ photoId });
      return { photoId, findings: findings.length };
    `);
    expect(done.calls).toBe(7);
    expect(done.changed).toContainEqual(
      expect.objectContaining({ tool: 'set_values', proposed: true }),
    );
    const { photoId } = done.value as { photoId: string };
    const looked = await client.callTool('export', {
      photoId,
      saveFor: 'small',
      format: null,
    });
    expect(looked.content[0]).toMatchObject({ type: 'resource' });
  });
});
