// Photoshop, Illustrator and Lightroom are the floor (RT-139): a call takes
// as many photos, points, ids and words as the person could give the
// editor. The only most a tool's input keeps is one the editor has too,
// listed here with where it is; anything else is a cap to take out.

import type { Provider, Tool } from '@photo/director-mcp';
import { layerTools } from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';

import {
  createCheckProvider,
  createDocumentProvider,
  createFilesProvider,
  createModelsProvider,
  createRenderProvider,
  createRunProvider,
  createWorkspaceProvider,
  toolInput,
} from '../src';
import { createMemoryWindow, testSandbox } from '../testing';
import { connectAgent } from './connect';

const unused = async () => {
  throw new Error('not in this test');
};

const window = createMemoryWindow();
const providers: Provider[] = [
  createDocumentProvider(window),
  createRenderProvider(window),
  createCheckProvider(window),
  createWorkspaceProvider(window),
  createFilesProvider({
    photos: window.photos,
    openFile: unused,
    importFolder: unused,
    saveFile: unused,
  }),
  createModelsProvider(window),
  createRunProvider({ sandbox: testSandbox }),
];
const tools: Tool[] = providers.flatMap((provider) => provider.tools);

type Node = Record<string, unknown>;

/** Every most of a count or a length in a schema, as `path: most`. */
function mostsOf(schema: Node, at: string, found: string[]) {
  // A pair or a box is its shape, not a count: its length is fixed.
  if (
    typeof schema.maxItems === 'number' &&
    schema.minItems !== schema.maxItems
  ) {
    found.push(`${at}: ${schema.maxItems} items`);
  }
  if (typeof schema.maxLength === 'number') {
    found.push(`${at}: ${schema.maxLength} letters`);
  }
  for (const [key, value] of Object.entries(schema)) {
    if (!value || typeof value !== 'object') continue;
    if (key === 'properties') {
      for (const [name, field] of Object.entries(value as Node)) {
        mostsOf(field as Node, `${at}.${name}`, found);
      }
    } else if (key === 'items' || key === 'additionalProperties') {
      mostsOf(value as Node, `${at}[]`, found);
    } else if (Array.isArray(value)) {
      for (const each of value) {
        if (each && typeof each === 'object') mostsOf(each as Node, at, found);
      }
    }
  }
  return found;
}

/** What `schema` finds wrong with `value` at the keys `at` matches. */
const wrongAt = (schema: z.ZodType, value: unknown, at: RegExp) => {
  const parsed = schema.safeParse(value);
  if (parsed.success) return [];
  return parsed.error.issues
    .filter((issue) => issue.path.some((key) => at.test(String(key))))
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`);
};

const json = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Node;

/**
 * The mosts that stay: each the editor's own, so a longer one would be
 * cut there without a word. Words the document trims (`doc`'s export
 * settings), and an element's values from the engine's own specs (layers
 * below). Names have none (RT-139: a layer's, an action's, a preset's, a
 * photo's … were 60, 80 and 120), nor a watermark's words (were 120).
 */
const KEPT = [
  'artboards.rect: 4 items', // [width, height] or [x, y, width, height]
  'export_photos.settings.names: 200 letters', // doc export-settings
  'export_photos.settings.screens[].suffix: 40 letters',
  'export_presets.settings.names: 200 letters', // doc export-settings
  'export_presets.settings.screens[].suffix: 40 letters',
  'slices.scales[].suffix: 40 letters',
];

describe('a tool’s input', () => {
  test('keeps no most of a count or a length but the editor’s own', () => {
    const found = tools.flatMap((tool) =>
      mostsOf(json(tool.input), tool.name, []),
    );
    const own = (most: string) =>
      // A keyword, a title, a caption, a creator and a copyright as the
      // document keeps them (doc MAX_TEXT, INFO_TEXTS); a font's name as
      // print keeps it.
      /\b(keywords|addKeywords|removeKeywords|synonyms)\[\]: 200 letters$/.test(
        most,
      ) ||
      (/\.(name|parent|rename): 200 letters$/.test(most) &&
        most.startsWith('keywords.')) ||
      /\.(title|creator|copyright): 200 letters$/.test(most) ||
      /\.caption: 2000 letters$/.test(most) ||
      /\bfont: 200 letters$/.test(most);
    expect(found.filter((most) => !own(most)).sort()).toEqual([...KEPT].sort());
  });

  test('of an element keeps only the mosts its spec has', () => {
    // Tab stops are any length (RT-150); an area takes any number of parts.
    const found = layerTools.flatMap((tool) =>
      mostsOf(json(toolInput(tool)), tool.id, []),
    );
    expect(found.filter((most) => /tabStops|parts|modify/.test(most))).toEqual(
      [],
    );
  });
});

describe('a call past an old most', () => {
  test('counts 1001 points, all numbered', async () => {
    const { call } = await connectAgent(createMemoryWindow(), 'auto');
    const points = Array.from({ length: 1001 }, (_, i) => ({
      x: i % 100,
      y: Math.floor(i / 100),
    }));
    const { data } = await call('count', {
      photoId: 'beach.jpg',
      action: 'add',
      group: null,
      points,
      number: null,
      name: null,
      color: null,
      visible: null,
      marker: null,
      label: null,
      remove: null,
    });
    expect(JSON.stringify(data)).toContain('1001');
  });

  test('takes 201 photos to export, 101 slices, 501 shared items, 11 samplers and a 201-letter name', () => {
    /** What a tool's input finds wrong with `args`: nothing when it takes them. */
    const wrong = (name: string, args: Record<string, unknown>) => {
      const found = tools.find((tool) => tool.name === name);
      if (!found) throw new Error(name);
      const parsed = found.input.safeParse(args);
      return parsed.success
        ? []
        : parsed.error.issues.map((each) => each.message);
    };
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
    expect(
      wrong('export_photos', {
        photoIds: ids(201),
        preset: null,
        settings: null,
        save: null,
      }),
    ).toEqual([]);
    expect(
      wrong('slices', {
        photoId: null,
        action: 'remove',
        id: null,
        name: null,
        box: null,
        of: null,
        alone: null,
        ids: ids(101),
        scales: null,
      }),
    ).toEqual([]);
    expect(
      wrong('libraries', {
        photoId: null,
        action: 'remove',
        ids: ids(501),
        kinds: null,
        layers: null,
        name: null,
        at: null,
      }),
    ).toEqual([]);
    expect(
      wrong('sample', {
        photoId: null,
        points: Array.from({ length: 11 }, () => ({ x: 0.5, y: 0.5 })),
        size: null,
        region: null,
        upTo: null,
      }),
    ).toEqual([]);
    expect(
      wrong('group_into_layer', {
        photoId: null,
        stepIds: ['s'],
        name: 'a'.repeat(201),
        layerId: null,
      }),
    ).toEqual([]);
  });

  test('takes grids of 999 dividers and 500 spokes, a 100 × 100 split and a 17-line mesh', () => {
    // Illustrator's grid tools take 999 dividers; nothing caps the rest.
    /** What a tool's input finds wrong with these counts, the rest left out. */
    const counts = (name: string, args: Record<string, unknown>) => {
      const found = tools.find((tool) => tool.name === name);
      if (!found) throw new Error(name);
      const parsed = found.input.safeParse(args);
      if (parsed.success) return [];
      return parsed.error.issues
        .filter((issue) =>
          issue.path.some((key) =>
            /^(rows|columns|rings|spokes|subdivisions)$/.test(String(key)),
          ),
        )
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    };
    expect(
      counts('paint', {
        lines: { rows: 999, columns: 999, rings: 999, spokes: 500 },
      }),
    ).toEqual([]);
    expect(
      counts('path_ops', { action: 'split_grid', rows: 100, columns: 100 }),
    ).toEqual([]);
    expect(
      counts('path_ops', { action: 'mesh', rows: 17, columns: 17 }),
    ).toEqual([]);
    expect(
      counts('guides', {
        action: 'layout',
        layout: { columns: 101, rows: 101 },
        grid: { every: 10, subdivisions: 101 },
      }),
    ).toEqual([]);
  });

  test('takes values past the old ranges: text size, grid repeat, Transform copies, skew', () => {
    // Photoshop's and Illustrator's ranges are the floor (RT-139).
    const element = (id: string) => {
      const found = layerTools.find((tool) => tool.id === id);
      if (!found) throw new Error(id);
      return toolInput(found);
    };
    const input = (name: string) => {
      const found = tools.find((tool) => tool.name === name);
      if (!found) throw new Error(name);
      return found.input;
    };
    // A text from 0.001% of the shorter side, as large as asked (was 1–40).
    expect(wrongAt(element('layer:text'), { size: 0.001 }, /^size$/)).toEqual(
      [],
    );
    expect(wrongAt(element('layer:text'), { size: 2_000 }, /^size$/)).toEqual(
      [],
    );
    // Tracking −100–1000% (was −10–60), a run at any size (was 10–1000%).
    expect(
      wrongAt(
        element('layer:text'),
        { letterSpacing: 1_000 },
        /^letterSpacing$/,
      ),
    ).toEqual([]);
    expect(
      wrongAt(
        input('text_style'),
        { style: { scale: 50_000, letterSpacing: -100 } },
        /^(scale|letterSpacing)$/,
      ),
    ).toEqual([]);
    // A grid repeat of any rows and columns (was 50 × 50).
    expect(
      wrongAt(
        element('layer:repeat'),
        { rows: 200, columns: 120 },
        /^(rows|columns)$/,
      ),
    ).toEqual([]);
    // Any number of Transform effect copies (was 50).
    const effects = layerTools
      .map((tool) => (toolInput(tool) as z.ZodObject).shape.effects)
      .find(Boolean);
    if (!effects) throw new Error('no element with live effects');
    expect(
      wrongAt(effects, [{ type: 'transform', copies: 500 }], /^copies$/),
    ).toEqual([]);
    // A slant to 89.99°, never 90 (was 80).
    expect(
      wrongAt(input('reshape'), { skew: [89.99, -89.99] }, /^skew$/),
    ).toEqual([]);
    expect(wrongAt(input('reshape'), { skew: [90, 0] }, /^skew$/)).not.toEqual(
      [],
    );
  });

  test('takes a box, a resize, letters and a Transform effect past the old ranges', () => {
    const element = (id: string) => {
      const found = layerTools.find((tool) => tool.id === id);
      if (!found) throw new Error(id);
      return toolInput(found);
    };
    // A box any size and anywhere (was 4× the image).
    const placement = {
      x: -40,
      y: 3,
      width: 100,
      height: 0.25,
      rotation: 12.3456,
    };
    expect(
      wrongAt(element('layer:shape'), { placement }, /^(width|height)$/),
    ).toEqual([]);
    expect(
      wrongAt(
        element('layer:shape'),
        { placement: { ...placement, width: 0 } },
        /^width$/,
      ),
    ).not.toEqual([]);
    // A resize by any percentage (was 1–400%).
    expect(
      wrongAt(element('layer:resize'), { scale: 2_000 }, /^scale$/),
    ).toEqual([]);
    // A baseline shift any way (was ±100%), and the schema stays JSON.
    for (const shift of [-500, 500]) {
      expect(
        wrongAt(
          element('layer:text'),
          { baselineShift: shift },
          /^baselineShift$/,
        ),
      ).toEqual([]);
    }
    expect(JSON.stringify(json(element('layer:text')))).not.toContain(
      'Infinity',
    );
    const textStyle = tools.find((tool) => tool.name === 'text_style');
    if (!textStyle) throw new Error('text_style');
    expect(
      wrongAt(
        textStyle.input,
        {
          style: {
            horizontalScale: 0.01,
            verticalScale: 5_000,
            baselineShift: -5_000,
          },
        },
        /^(horizontalScale|verticalScale|baselineShift)$/,
      ),
    ).toEqual([]);
    // A Transform effect scaled and moved any amount (were 0–1000%, ±100%).
    const effects = layerTools
      .map((tool) => (toolInput(tool) as z.ZodObject).shape.effects)
      .find(Boolean);
    if (!effects) throw new Error('no element with live effects');
    expect(
      wrongAt(
        effects,
        [{ type: 'transform', scaleX: 5_000, moveX: -500, moveY: 800 }],
        /^(scaleX|moveX|moveY)$/,
      ),
    ).toEqual([]);
    expect(JSON.stringify(json(effects))).not.toContain('Infinity');
  });

  test('takes Lightroom’s print, book, slideshow and web past the old ranges', () => {
    // A print grid of any rows and columns (was 20 × 20), type from 0.01 pt
    // with no most (was 4–144) and tracking −100–1000% (was −10–60).
    const settings = (name: string) => {
      const found = tools.find((tool) => tool.name === name);
      if (!found) throw new Error(name);
      const shape = (found.input as z.ZodObject).shape.settings;
      return (shape as z.ZodNullable<z.ZodObject>).unwrap();
    };
    const words = { text: 'w', color: null, size: 2_000, tracking: 1_000 };
    const all = /^(rows|columns|size|tracking)$/;
    expect(
      wrongAt(
        settings('print_photos').partial(),
        { rows: 40, columns: 30, caption: { ...words, size: 0.01 } },
        all,
      ),
    ).toEqual([]);
    expect(
      wrongAt(
        settings('book_photos').partial(),
        { caption: { ...words, size: 0.01 } },
        all,
      ),
    ).toEqual([]);
    expect(
      wrongAt(
        settings('slideshow_photos').partial(),
        { texts: [{ ...words, size: 200, anchor: null }] },
        all,
      ),
    ).toEqual([]);
    // A web gallery in any number of columns (was 1–10), its pictures
    // any size (were 64–1200 and 320–4096 px).
    expect(
      wrongAt(
        settings('web_gallery'),
        { columns: 24, thumb: 16, large: 8_000 },
        /^(columns|thumb|large)$/,
      ),
    ).toEqual([]);
    // A slide as long as a video goes (was 60 seconds), never longer.
    const slideshow = settings('slideshow_photos').partial();
    expect(wrongAt(slideshow, { slide: 600 }, /^slide$/)).toEqual([]);
    expect(wrongAt(slideshow, { slide: 40_000 }, /^slide$/)).not.toEqual([]);
    // Lightroom's slideshow video and Photoshop's Render Video end at 60 fps.
    expect(wrongAt(slideshow, { fps: 61 }, /^fps$/)).not.toEqual([]);
  });
});
