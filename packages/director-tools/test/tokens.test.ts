// A token proxy (docs/desktop-strategy.md §1, "재는 법"): what an agent
// reads, in characters, for a few scripted jobs. Not a model's count, but
// it moves with it and is the same every run, so a change that makes the
// agent read much more fails here. The bounds have some room; lower them
// when the numbers go down for good.
//
// The "was" numbers are from 2026-10-08, before edits said only what
// changed, get_photo gave a line per step unless asked for more, check
// answered without an image, and the tool list was cut to a few with the
// rest reached through run and help.

import type { JsonObject } from '@photo/director-mcp';
import { describe, expect, test, vi } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

// This file drives whole designs (a poster, ten layers) through the
// Director as an agent does: one to five seconds a test alone, many times
// that when turbo runs every package's tests at once on a loaded machine,
// so its tests may take a minute rather than Vitest's five seconds.
vi.setConfig({ testTimeout: 60_000 });

const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});

type Agent = Awaited<ReturnType<typeof connectAgent>>;

/** Calls the edits in turn; how many characters their results were. */
async function edits(agent: Agent, calls: [string, JsonObject][]) {
  let read = 0;
  const results = [];
  for (const [name, args] of calls) {
    const { data, text } = await agent.call(name, args);
    read += text.length;
    results.push(data);
  }
  return { read, results };
}

/** get_photo at each detail, and check: how many characters each is. */
async function reads(agent: Agent, photoId: string, one: string) {
  const size = async (name: string, args: JsonObject) =>
    (await agent.call(name, args)).text.length;
  return {
    summary: await size('get_photo', { photoId, detail: null }),
    layers: await size('get_photo', { photoId, detail: 'layers' }),
    one: await size('get_photo', { photoId, detail: one }),
    check: await size('check', { photoId }),
  };
}

describe('what an agent reads', () => {
  test('the tool list, and what a model looks up to start', async () => {
    const agent = await connectAgent(createMemoryWindow());
    const listed = JSON.stringify(await agent.client.listTools()).length;
    // Was about 36 500 for 36 tools, sent with every turn; now the few
    // listed ones (docs/desktop-strategy.md §1, item 2).
    expect(listed).toBeLessThan(7_500);
    // Read once, when needed: the methods, one method, one element. The
    // methods' list grows a line a tool (3 500 before arrange, 3 600 before
    // list_recent and open_recent, then the faces, the models and trace;
    // 3 900 before id_photo; 3 300 once the tools, recipes and ready-made
    // layers went, 2026-10-19; 3 500 before artboards and canvas_size; 3 600
    // before paint; 3 700 before path_ops; 3 800 before channels; 3 900
    // before the library's set_metadata, get_metadata, collections,
    // snapshots and virtual_copy, and sample; 4 400 before define_pattern;
    // 4 500 before blend and recolor; 4 700 before shape_builder and
    // calculations; 5 000 before text_style; 5 200 before slideshow_photos; 5 400 before book_photos; 5 500 before web_gallery, variables, measure, count and straighten;
    // 5 800 before timeline; 5 900 before shape_builder's knife; 6 000
    // before selection's box and layer; 6 100 before import_photos; 6 200
    // before reshape_body; 6 300 before font_axes and cull; 6 400 before
    // find_text; 6 500 before path_ops' guides and edit_path's average;
    // 6 600 until a line named only the first three optional arguments,
    // 2026-10-22; 5 800 before pick_white_balance; 5 900 before focus_blur;
    // 6 000 before history; 6 100 before before_after;
    // 6 200 before merge_photos and collage_photos; 6 400 before
    // measurements; 6 500 before read_text and text_to_layer;
    // 6 600 before color_samples; 6 700 before replace_sky changed a sky
    // that is in; 6 800 before find_things).
    const help = async (topic: string | null) =>
      (await agent.call('help', { topic })).text.length;
    expect(await help(null)).toBeLessThan(6_900);
    expect(await help('addLayer')).toBeLessThan(1_000);
    // A shape's page: 4 000 before its width profile and width points,
    // 4 300 before the envelope's top object and Distort Appearance, 4 400
    // before the pattern fill, 4 500 before aligned dashes and the radial
    // fill's middle and focal point, 4 600 before Puppet Warp's pins, 4 700
    // before live corners and the ellipse's pie; 4 800 until the width
    // profile went to help("strokes") and the box's drag hint left,
    // 2026-10-22.
    expect(await help('layer:shape')).toBeLessThan(4_100);
    expect(await help('layer:path')).toBeLessThan(4_400);
    // The pages most tasks read, and read again on every turn after
    // (bench 2026-10-22): text's was 17 305 with its paragraph, OpenType,
    // area type, path, vertical and range values and its 55 fonts in
    // full; now those are topics and a long list shows its first few.
    expect(await help('layer:text')).toBeLessThan(5_800);
    expect(await help('masks')).toBeLessThan(3_500);
    // Its strokes' source (from) is on it since set_values kept it.
    expect(await help('layer:heal')).toBeLessThan(3_300);
    // A long list of choices in full, asked for.
    expect(
      (await agent.call('help', { topic: 'layer:text.font' })).text,
    ).toContain('g:Nanum Pen Script');
  });

  test('a poster in one script instead of six calls', async () => {
    const agent = await connectAgent(createMemoryWindow([]));
    const { photoId } = (
      await agent.call('new_canvas', {
        width: 1080,
        height: 1350,
        background: '#ffffff',
        name: 'Poster',
        pages: null,
        gap: null,
      })
    ).data;
    const { text } = await agent.call('run', {
      code: `
        const photoId = ${JSON.stringify(photoId)};
        const box = (x, y, width, height) => ({ x, y, width, height, rotation: 0 });
        await photo.addLayer({ photoId, toolId: 'layer:fill', values: { color: '#1d3557' } });
        const title = await photo.addLayer({ photoId, toolId: 'layer:text', values: { text: 'Summer Sale', position: 'free', placement: box(0.1, 0.1, 0.8, 0.2) } });
        await photo.addLayer({ photoId, toolId: 'layer:text', values: { text: 'Up to 50% off', position: 'free', placement: box(0.2, 0.35, 0.6, 0.08) } });
        await photo.addLayer({ photoId, toolId: 'layer:shape', values: { shape: 'star', placement: box(0.4, 0.55, 0.2, 0.16) } });
        await photo.addLayer({ photoId, toolId: 'layer:shape', values: { shape: 'ellipse', placement: box(0.7, 0.7, 0.2, 0.16) } });
        await photo.setValues({ photoId, stepId: title.stepId, values: { color: '#ffcc00' } });
        return title.stepId;
      `,
      timeoutSeconds: null,
    });
    // The same six edits one call each read about 2 100 characters.
    expect(text.length).toBeLessThan(900);
  });

  test('a poster on a blank canvas', async () => {
    const agent = await connectAgent(createMemoryWindow([]));
    const { photoId } = (
      await agent.call('new_canvas', {
        width: 1080,
        height: 1350,
        background: '#ffffff',
        name: 'Poster',
        pages: null,
        gap: null,
      })
    ).data;
    const layer = (
      toolId: string,
      values: JsonObject,
    ): [string, JsonObject] => [
      'add_layer',
      { photoId, toolId, values, layerId: null },
    ];
    const made = await edits(agent, [
      layer('layer:fill', { color: '#1d3557' }),
      layer('layer:text', {
        text: 'Summer Sale',
        position: 'free',
        placement: box(0.1, 0.1, 0.8, 0.2),
      }),
      layer('layer:text', {
        text: 'Up to 50% off',
        position: 'free',
        placement: box(0.2, 0.35, 0.6, 0.08),
      }),
      layer('layer:shape', {
        shape: 'star',
        placement: box(0.4, 0.55, 0.2, 0.16),
      }),
      layer('layer:shape', {
        shape: 'ellipse',
        placement: box(0.7, 0.7, 0.2, 0.16),
      }),
    ]);
    const title = made.results[1].stepId as string;
    const set = await edits(agent, [
      ['set_values', { photoId, stepId: title, values: { color: '#ffcc00' } }],
    ]);
    // Six edits: was 5 659 characters with each result giving the whole step.
    expect(made.read + set.read).toBeLessThan(2_400);
    const read = await reads(agent, photoId, title);
    expect(read.summary).toBeLessThan(1_400); // was 4 773
    expect(read.layers).toBeLessThan(2_200);
    // 900 before text's hyphenation and justification settings, 1 000
    // before Korean line breaks, marks and the room beside Latin.
    expect(read.one).toBeLessThan(1_050);
    expect(read.check).toBeLessThan(1_000);
  });

  test('a photo with adjustments', async () => {
    const agent = await connectAgent(createMemoryWindow());
    const photoId = 'beach.jpg';
    const layer = (
      toolId: string,
      values: JsonObject | null = null,
    ): [string, JsonObject] => [
      'add_layer',
      { photoId, toolId, values, layerId: null },
    ];
    const made = await edits(agent, [
      layer('layer:adjust', { brightness: 10 }),
      layer('layer:crop'),
      layer('layer:resize'),
      layer('layer:vignette'),
      layer('layer:encode'),
    ]);
    // Was 2 505 for four edits, one of them a recipe.
    expect(made.read).toBeLessThan(1_400);
    const read = await reads(agent, photoId, made.results[0].stepId);
    expect(read.summary).toBeLessThan(900); // was 2 091
    expect(read.layers).toBeLessThan(1_000);
    expect(read.check).toBeLessThan(250);
  });

  test('a design of ten layers', async () => {
    const agent = await connectAgent(createMemoryWindow([]));
    const { photoId } = (
      await agent.call('new_canvas', {
        width: 1200,
        height: 800,
        background: '#ffffff',
        name: 'Design',
        pages: null,
        gap: null,
      })
    ).data;
    const made = await edits(
      agent,
      Array.from({ length: 10 }, (_, i): [string, JsonObject] => [
        'add_layer',
        {
          photoId,
          toolId: i % 2 ? 'layer:text' : 'layer:shape',
          values: {
            ...(i % 2 ? { position: 'free', color: '#111111' } : {}),
            placement: box(i * 0.09, 0.1, 0.08, 0.1),
          },
          layerId: null,
        },
      ]),
    );
    expect(made.read).toBeLessThan(4_200); // was 8 626
    const read = await reads(agent, photoId, made.results[0].layerId);
    expect(read.summary).toBeLessThan(2_400); // was 8 447
    expect(read.layers).toBeLessThan(3_500);
    expect(read.one).toBeLessThan(1_150);
    expect(read.check).toBeLessThan(300);
  });
});
