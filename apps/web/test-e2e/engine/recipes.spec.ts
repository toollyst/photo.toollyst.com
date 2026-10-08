import type { Page } from '@playwright/test';

import {
  expect,
  photo,
  solidPhoto,
  stubCutoutModel,
  stubDenoiseModel,
  test,
  zipNames,
} from '../fixtures';
import {
  addTool,
  call,
  colorsAt,
  decode,
  exported,
  near,
  openImage,
  photoOf,
  start,
  textOf,
  undo,
} from './agent';

/*
 * Recipes: several tools (and layers) applied in one go, as one group and
 * one undo; saved by the person, and sent as a link. Ported from
 * presets.spec.ts and the recipe parts of boards.spec.ts and
 * companions.spec.ts, without their screens.
 */

type Row = {
  groupId?: string;
  stepId?: string;
  kind?: string;
  name?: string;
  toolId?: string;
  summary?: string;
  hidden?: boolean;
  contains?: Row[];
};

const apply = (page: Page, recipeId: string) =>
  call(page, 'apply_recipe', { photoId: null, recipeId });

/** Every row of the layers, groups opened, top-down as get_photo lists them. */
const rowsOf = (rows: Row[]): Row[] =>
  rows.flatMap((row) => [row, ...rowsOf(row.contains ?? [])]);

test('a recipe goes in as one group, its canvas and export steps apart, and one undo removes it', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  const { groupId } = await apply(page, 'instagram-post');
  const read = await photoOf(page);
  expect(read.layers).toEqual([
    expect.objectContaining({
      groupId,
      kind: 'recipe',
      name: 'Instagram Post',
      contains: [
        expect.objectContaining({ toolId: 'adjust-colors' }),
        expect.objectContaining({ toolId: 'sharpen-image' }),
      ],
    }),
  ]);
  expect(read.canvas).toEqual([
    expect.objectContaining({ toolId: 'social-media-size' }),
  ]);
  expect(read.export).toEqual([
    expect.objectContaining({ toolId: 'compress-image' }),
  ]);
  // A portrait post, 1080 px wide.
  const file = await exported(page);
  expect(await decode(page, file)).toMatchObject({
    width: 1080,
    height: 1350,
  });

  await undo(page);
  const after = await photoOf(page);
  expect(after.layers).toEqual([]);
  expect(after.canvas).toBeUndefined();
  expect(after.export).toBeUndefined();
});

test('steps saved as a recipe apply to another photo and survive a reload', async ({
  page,
}) => {
  await start(page);
  const a = await openImage(page, photo('a.png'));
  await openImage(page, photo('b.png'));
  await addTool(page, 'rotate-flip', { rotate: 90 });
  await addTool(page, 'black-and-white');
  const saved = await call(page, 'save_recipe', {
    photoId: null,
    name: 'My look',
    ids: null,
  });
  expect(saved.tools).toEqual(['rotate-flip', 'black-and-white']);

  await call(page, 'apply_recipe', {
    photoId: a,
    recipeId: saved.recipeId,
  });
  const read = await photoOf(page, a);
  expect(read.layers).toEqual([
    expect.objectContaining({
      kind: 'recipe',
      name: 'My look',
      contains: [expect.objectContaining({ toolId: 'black-and-white' })],
    }),
  ]);
  expect(read.canvas).toEqual([
    expect.objectContaining({ toolId: 'rotate-flip' }),
  ]);
  // Turned a quarter: 320 × 200 becomes 200 × 320.
  expect(
    await decode(page, await exported(page, { photoId: a })),
  ).toMatchObject({ width: 200, height: 320 });

  await start(page);
  const recipes = await call(page, 'list_recipes', {}, 'ask');
  expect(recipes.saved).toEqual([
    expect.objectContaining({ name: 'My look', recipeId: saved.recipeId }),
  ]);
});

/** Checks a finished file is whole, whatever kind it is. */
async function expectValidFile(page: Page, what: string) {
  const file = await exported(page);
  if (file.mimeType === 'application/zip') {
    expect(zipNames(file.bytes).length, what).toBeGreaterThan(1);
    return;
  }
  expect(file.mimeType, what).toMatch(/^image\//);
  const { width, height } = await decode(page, file);
  expect(width * height, what).toBeGreaterThan(0);
}

test('every built-in recipe applies cleanly and gives a file', async ({
  page,
}) => {
  // Applies the recipes one by one, so it grows with the recipe list.
  test.setTimeout(180_000);
  await stubCutoutModel(page);
  await stubDenoiseModel(page);
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  const { builtIn } = (await call(page, 'list_recipes', {}, 'ask')) as {
    builtIn: { recipeId: string }[];
  };
  expect(builtIn.length).toBeGreaterThanOrEqual(8);
  for (const { recipeId } of builtIn) {
    const applied = await apply(page, recipeId);
    expect(applied.changed, recipeId).toBe(true);
    await expectValidFile(page, recipeId);
    await undo(page);
    expect((await photoOf(page)).layers, recipeId).toEqual([]);
  }
});

test('a recipe’s group hides and is removed as one, and one undo brings it back', async ({
  page,
}) => {
  await start(page);
  const ORANGE: [number, number, number] = [220, 120, 60];
  await openImage(page, solidPhoto('photo.png', 320, 200, ORANGE));
  const { groupId } = await apply(page, 'web-ready');
  const read = await photoOf(page);
  expect(textOf(read.canvas)).toContain('resize-image');
  expect(textOf(read.export)).toContain('convert-image');
  expect(textOf(read.layers)).toContain('sharpen-image');

  await call(page, 'set_hidden', { photoId: null, id: groupId, hidden: true });
  expect((await photoOf(page)).layers).toEqual([
    expect.objectContaining({ groupId, hidden: true }),
  ]);
  // Hidden: the photo as it came in, at its size and type.
  const file = await exported(page);
  expect(file.mimeType).toBe('image/png');
  expect(await decode(page, file)).toMatchObject({ width: 320, height: 200 });
  await call(page, 'set_hidden', { photoId: null, id: groupId, hidden: false });

  await call(page, 'remove', { photoId: null, id: groupId });
  const removed = await photoOf(page);
  expect(removed.layers).toEqual([]);
  expect(removed.canvas).toBeUndefined();
  expect(removed.export).toBeUndefined();
  await undo(page);
  expect(textOf(await photoOf(page))).toContain('Web Ready');
});

test('ungrouping a recipe leaves its steps on their own', async ({ page }) => {
  await start(page);
  await openImage(page, photo());
  const { groupId } = await apply(page, 'email-friendly');
  await call(page, 'layer', {
    photoId: null,
    id: groupId,
    action: 'ungroup',
    name: null,
    strength: null,
    with: null,
  });
  const read = await photoOf(page);
  expect(textOf(read)).not.toContain('Email Friendly');
  expect(textOf(read.canvas)).toContain('resize-image');
  expect(textOf(read.export)).toContain('compress-to-size');
});

test('a recipe can hold layers, and saved again it keeps them', async ({
  page,
}) => {
  await start(page);
  const PHOTO: [number, number, number] = [220, 120, 60];
  await openImage(page, solidPhoto('photo.png', 320, 200, PHOTO));
  const { groupId } = await apply(page, 'shop-promo');
  const rows = rowsOf((await photoOf(page)).layers as Row[]);
  // Its layers, bottom up, each with what is on it.
  expect(rows.map((row) => row.name ?? row.toolId)).toEqual([
    'Shop Promo',
    'Footer band',
    'layer:shape',
    'layer:text',
    'Price tag',
    'layer:text',
    'Sale badge',
    'layer:shape',
    'layer:text',
  ]);
  expect(rows.filter((row) => row.kind === 'layer')).toHaveLength(3);

  // Hiding the recipe hides every layer in it.
  await call(page, 'set_hidden', { photoId: null, id: groupId, hidden: true });
  expect(near((await colorsAt(page, [[0.5, 0.5]]))[0], PHOTO)).toBe(true);
  await call(page, 'set_hidden', { photoId: null, id: groupId, hidden: false });

  // Saved as a recipe, the layers stay layers on the next photo.
  const saved = await call(page, 'save_recipe', {
    photoId: null,
    name: 'My promo',
    ids: null,
  });
  await openImage(page, solidPhoto('second.png', 320, 200, PHOTO));
  await apply(page, saved.recipeId as string);
  const again = rowsOf((await photoOf(page)).layers as Row[]);
  expect(again[0]).toMatchObject({ kind: 'recipe', name: 'My promo' });
  expect(again.filter((row) => row.kind === 'layer')).toHaveLength(3);
});

test('a recipe with a dated effect brings its date as a text layer', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('digicam.png', 400, 300));
  await apply(page, 'y2k-story');
  const rows = rowsOf((await photoOf(page)).layers as Row[]);
  const now = new Date();
  const today = `'${String(now.getFullYear()).slice(2)} ${now.getMonth() + 1} ${now.getDate()}`;
  expect(rows).toContainEqual(
    expect.objectContaining({ toolId: 'layer:text', summary: `“${today}”` }),
  );
});

test('a recipe goes to someone else as a link, layers and all', async ({
  page,
  browser,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  await apply(page, 'shop-promo');
  const saved = await call(page, 'save_recipe', {
    photoId: null,
    name: 'Our promo',
    ids: null,
  });
  const { link } = await call(
    page,
    'recipe_link',
    { recipeId: saved.recipeId },
    'ask',
  );
  expect(link).toMatch(/\/#recipe=[\w-]+$/);

  // Someone else, with nothing saved, opens it.
  const other = await browser.newContext();
  const errors: string[] = [];
  const them = await other.newPage();
  them.on('pageerror', (error) => errors.push(error.message));
  await start(them, link as string);
  await expect
    .poll(async () =>
      textOf((await call(them, 'list_recipes', {}, 'ask')).saved),
    )
    .toContain('Our promo');
  // The next photo opened gets it.
  await openImage(them, photo('theirs.png', 320, 200));
  const rows = rowsOf((await photoOf(them)).layers as Row[]);
  expect(rows[0]).toMatchObject({ kind: 'recipe', name: 'Our promo' });
  expect(rows.filter((row) => row.kind === 'layer')).toHaveLength(3);
  expect(errors).toEqual([]);
  await other.close();
});

test('recipes built on Auto Enhance sharpen once, through its own controls', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  for (const recipeId of ['travel-pop', 'video-thumbnail']) {
    await apply(page, recipeId);
    const tools = textOf((await photoOf(page)).layers);
    expect(tools).toContain('auto-enhance');
    expect(tools).not.toContain('sharpen-image');
    await undo(page);
  }
});
