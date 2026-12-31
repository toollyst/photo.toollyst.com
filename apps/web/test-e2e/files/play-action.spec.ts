import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  test,
} from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';
import { dialogOf, grays, keptOf, notice, seenOnHome } from './put-on-photos';

/*
 * Actions by hand (docs/build/items/S-44.md): recorded or kept from the
 * history, their steps changed, seen on a few photos before they are
 * played, those that failed tried again, and taken back whole.
 */

// The files imported are found again when a work opens.
test.use({ diskProfile: true });

const editor = (page: Page) => page.locator('[data-studio="editor"]');
const columnOf = (page: Page) =>
  page.getByRole('complementary', { name: 'Properties' });

const setValue = async (page: Page, name: string, value: number) => {
  await columnOf(page).getByRole('spinbutton', { name }).fill(String(value));
  await page.keyboard.press('Tab');
};

async function agent(page: Page, name: string, args: Record<string, unknown>) {
  const made = await callTool(page, name, args, 'auto');
  expect(made.isError, made.text).toBeFalsy();
  return made;
}

async function open(page: Page, name: string) {
  await libraryOf(page).press(name).click();
  await expect(editor(page)).toBeVisible();
}

/** Every photo but the one the action is from, picked on Home, and the actions asked for. */
async function askOnOthers(page: Page, from: string) {
  await libraryOf(page).press(from).focus();
  await page.keyboard.press('ControlOrMeta+a');
  await libraryOf(page)
    .press(from)
    .click({ modifiers: ['ControlOrMeta'] });
  await page.getByRole('button', { name: 'More', exact: true }).click();
  // Its keys are said whole.
  const menu = page.getByRole('menu');
  expect(
    await menu.evaluate((each) => each.scrollWidth - each.clientWidth),
  ).toBeLessThanOrEqual(0);
  await page.getByRole('menuitem', { name: 'Play an action…' }).click();
}

const playing = (page: Page) => {
  const made = dialogOf(page, 'Actions');
  const { dialog } = made;
  return {
    ...made,
    /** An action of the list, by its name; its hint is part of what it is called. */
    row: (name: string) =>
      dialog.locator('button[aria-pressed]').filter({ hasText: name }),
    steps: dialog.getByRole('list', { name: 'Steps' }).getByRole('listitem'),
    play: (count: number) =>
      dialog.getByRole('button', {
        name: count === 1 ? 'Play on 1 photo' : `Play on ${count} photos`,
      }),
  };
};

/** An action of what an agent does to the first photo, kept from its history. */
async function keepAction(
  page: Page,
  edits: [string, Record<string, unknown>][],
  name: string,
) {
  await open(page, 'gray-0.png');
  for (const [tool, args] of edits) await agent(page, tool, args);
  await agent(page, 'actions', {
    action: 'from_history',
    count: edits.length,
    name,
  });
  await page.goBack();
  await expect(libraryOf(page).press('gray-0.png')).toBeVisible();
}

test('recorded in the editor, seen and played on Home, and one Undo takes it all back', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, grays(120, 120, 60, 180));
  await open(page, 'gray-0.png');
  await columnOf(page).getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Record an action' }).click();
  const pill = page.locator('[data-recording]');
  await expect(pill).toContainText('Recording · 0 steps');
  await setValue(page, 'Exposure', 20);
  await expect(pill).toContainText('Recording · 1 step');
  await setValue(page, 'Contrast', 30);
  await setValue(page, 'Highlights', 40);
  await expect(pill).toContainText('Recording · 3 steps');
  // One taken back isn't in it.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(pill).toContainText('Recording · 2 steps');
  await pill.getByRole('button', { name: 'Finish' }).click();
  await expect(pill).toBeHidden();

  const { dialog, steps, row, looks, ready, seen, play } = playing(page);
  await expect(steps).toHaveCount(2);
  const name = dialog.getByRole('textbox', { name: 'Action name' });
  await expect(name).toHaveValue('Action 1');
  await name.fill('Brighter');
  await page.keyboard.press('Enter');
  await expect(row('Brighter')).toHaveAttribute('aria-pressed', 'true');
  // No other photo is open: there is nothing to play it on.
  await dialog.getByRole('button', { name: 'Done' }).click();
  await page.goBack();

  await askOnOthers(page, 'gray-0.png');
  await expect(looks).toHaveCount(3);
  await ready();
  await expect(row('Brighter')).toHaveAttribute('aria-pressed', 'true');
  await expect(row('Brighter')).toContainText('2 steps');
  const names = await looks.evaluateAll((all) =>
    all.map((each) => each.getAttribute('title')),
  );
  const at = names.indexOf('gray-1.png');
  const shown = await seen(at);
  expect(shown).toBeGreaterThan(130);
  await play(3).click();
  await expect(dialog).toBeHidden();
  const done = notice(page, 'Played on 3 photos');
  await expect(done).toBeVisible();
  await expect
    .poll(() => seenOnHome(page, 'gray-1.png'), { timeout: 20_000 })
    .toBeGreaterThan(shown - 4);
  expect(await seenOnHome(page, 'gray-1.png')).toBeLessThan(shown + 4);
  expect(
    (await keptOf(page, 'gray-2.png')).find(
      ({ toolId }) => toolId === 'layer:adjust',
    )?.values,
  ).toMatchObject({ contrast: 30 });
  await done.getByRole('button', { name: 'Undo' }).click();
  await expect(notice(page, '3 photos are as they were')).toBeVisible();
  await expect
    .poll(() => seenOnHome(page, 'gray-1.png'), { timeout: 20_000 })
    .toBeLessThan(123);
  expect(await keptOf(page, 'gray-2.png')).toEqual([]);
});

test('kept from an edit of the history on, and played on the others that are open, each one undo', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, grays(120, 90));
  await libraryOf(page).press('gray-0.png').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(editor(page)).toBeVisible();
  const strip = page.getByRole('navigation', { name: 'Open photos' });
  await strip.getByRole('button', { name: 'gray-0.png', exact: true }).click();
  await setValue(page, 'Exposure', 20);
  await setValue(page, 'Contrast', 30);
  await setValue(page, 'Highlights', 40);
  const column = columnOf(page);
  await column.getByRole('tab', { name: 'History' }).click();
  await column.getByText('Contrast 0 → 30').click({ button: 'right' });
  await page
    .getByRole('menuitem', { name: 'Keep as an action from here…' })
    .click();
  const { dialog, steps, looks, ready, play } = playing(page);
  await expect(steps).toHaveCount(2);
  await expect(looks).toHaveCount(1);
  await page.keyboard.press('Enter');
  await ready();
  await play(1).click();
  await expect(notice(page, 'Played on 1 photo')).toBeVisible();
  await expect(dialog).toBeHidden();
  await strip.getByRole('button', { name: 'gray-1.png', exact: true }).click();
  await column.getByRole('tab', { name: 'Layers' }).click();
  const field = (name: string) => column.getByRole('spinbutton', { name });
  await expect(field('Contrast')).toHaveValue('30');
  await expect(field('Highlights')).toHaveValue('40');
  await expect(field('Exposure')).toHaveValue('0');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(field('Contrast')).toHaveValue('0');
  await expect(field('Highlights')).toHaveValue('0');
});

test('its steps are turned off, moved, changed and deleted; what is shown follows, and it is so after a reload', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, grays(120, 120));
  await keepAction(
    page,
    [
      ['add_layer', { toolId: 'layer:adjust', values: { exposure: 30 } }],
      // Half the photo, then all of it another way: which is over which shows.
      ['add_layer', { toolId: 'layer:fill', values: { color: '#101010' } }],
      ['add_layer', { toolId: 'layer:fill', values: { color: '#f0f0f0' } }],
    ],
    'Three',
  );
  await askOnOthers(page, 'gray-0.png');
  const { dialog, steps, ready, seen, row, play } = playing(page);
  await expect(steps).toHaveCount(3);
  await ready();
  await expect.poll(() => seen(0)).toBe(240);
  // Moved by the keys: the light one is under the dark one now.
  await steps.nth(2).getByRole('checkbox').focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect.poll(() => seen(0)).toBe(16);
  // By the hand, back again.
  const grip = steps.nth(1).locator('.cursor-grab');
  const from = await grip.boundingBox();
  const to = await steps.nth(2).boundingBox();
  if (!from || !to) throw new Error('no steps');
  await page.mouse.move(from.x + 8, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 8, to.y + to.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => seen(0)).toBe(240);
  await steps.nth(2).getByRole('checkbox').click();
  await expect.poll(() => seen(0)).toBe(16);
  await steps
    .nth(1)
    .getByRole('button', { name: /^More for/ })
    .click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(steps).toHaveCount(2);
  await expect.poll(() => seen(0)).toBeGreaterThan(130);
  const bright = await seen(0);
  // The value it sets.
  await steps.nth(0).getByRole('button', { expanded: false }).first().click();
  const value = steps.nth(0).getByRole('spinbutton', { name: 'Exposure' });
  await expect(value).toHaveValue('30');
  await value.fill('60');
  await page.keyboard.press('Tab');
  await expect.poll(() => seen(0)).toBeGreaterThan(bright + 20);
  const brighter = await seen(0);
  await expect(steps.nth(0)).toContainText('Exposure');
  await dialog.getByRole('button', { name: 'More for Three' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await dialog.getByRole('textbox', { name: 'Action name' }).fill('하나');
  await page.keyboard.press('Enter');
  await expect(row('하나')).toBeVisible();

  await page.reload();
  await askOnOthers(page, 'gray-0.png');
  await expect(row('하나')).toHaveAttribute('aria-pressed', 'true');
  await expect(steps).toHaveCount(2);
  await expect(steps.nth(1).getByRole('checkbox')).not.toBeChecked();
  await ready();
  await expect.poll(() => seen(0)).toBe(brighter);
  // Deleted, and brought back where it was.
  await dialog.getByRole('button', { name: 'More for 하나' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(steps).toHaveCount(0);
  await expect(play(1)).toBeDisabled();
  await dialog.getByRole('button', { name: 'Undo' }).click();
  await expect(row('하나')).toBeVisible();
  await expect(steps).toHaveCount(2);
  await play(1).click();
  await expect(notice(page, 'Played on 1 photo')).toBeVisible();
});

/** A photo's folder on the device under another name, so that it can't be read, or back. */
const hide = (page: Page, name: string, hidden: boolean) =>
  page.evaluate(
    async ({ name, hidden }) => {
      const root = await navigator.storage.getDirectory();
      const works = await root.getDirectoryHandle('works');
      for await (const folder of works.values()) {
        if (folder.kind !== 'directory') continue;
        const kept = await folder.getFileHandle('work.json');
        const record = JSON.parse(await (await kept.getFile()).text());
        if (record.name !== name) continue;
        const [from, to] = hidden
          ? ['document.json', 'away.json']
          : ['away.json', 'document.json'];
        const text = await (
          await (await folder.getFileHandle(from)).getFile()
        ).text();
        const file = await folder.getFileHandle(to, { create: true });
        const writable = await file.createWritable();
        await writable.write(text);
        await writable.close();
        await folder.removeEntry(from);
        return;
      }
      throw new Error(`no ${name}`);
    },
    { name, hidden },
  );

test('one of fifty can’t be read: the others are done, and only it is tried again', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await importDrawn(
    page,
    grays(120, ...Array.from({ length: 50 }, (_, i) => 40 + i * 3)),
  );
  await keepAction(
    page,
    [
      ['add_layer', { toolId: 'layer:adjust', values: { exposure: 30 } }],
      ['add_layer', { toolId: 'layer:vignette', values: { amount: -40 } }],
    ],
    'Look',
  );
  await hide(page, 'gray-7.png', true);
  await askOnOthers(page, 'gray-0.png');
  const { play } = playing(page);
  await expect(play(50)).toBeEnabled();
  await play(50).click();
  await expect(notice(page, 'Played on 49 photos')).toBeVisible({
    timeout: 30_000,
  });
  const failed = notice(page, '1 photo couldn’t be read');
  await expect(failed).toBeVisible();
  await hide(page, 'gray-7.png', false);
  const before = await keptOf(page, 'gray-8.png');
  await failed.getByRole('button', { name: 'Try again' }).click();
  await expect(notice(page, 'Played on 1 photo')).toBeVisible();
  expect(
    (await keptOf(page, 'gray-7.png')).map(({ toolId }) => toolId),
  ).toEqual(before.map(({ toolId }) => toolId));
  // Not on the others twice.
  expect(await keptOf(page, 'gray-8.png')).toEqual(before);
});

test('what the first photo was asked is asked of each: Auto; and pixels of it go nowhere', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, [
    ...grays(120, 40, 200).map((each, i) => ({
      ...each,
      red: [0.2, 0.5, 0.7][i],
    })),
  ]);
  await open(page, 'gray-0.png');
  await agent(page, 'actions', { action: 'record', name: 'Asked' });
  await columnOf(page)
    .getByRole('button', { name: 'Auto', exact: true })
    .click();
  const pill = page.locator('[data-recording]');
  await expect(pill).toContainText('1 step');
  // A stamp is of the pixels of whichever photo it is made on.
  const read = await agent(page, 'get_photo', {});
  const [own] = read.data.layers as { stepId: string }[];
  await agent(page, 'layer', { id: own.stepId, action: 'stamp' });
  await expect(pill).toContainText('2 steps');
  await pill.getByRole('button', { name: 'Finish' }).click();
  const { dialog, steps, ready, play } = playing(page);
  await expect(steps.nth(0)).toContainText('Worked out from each photo');
  await expect(steps.nth(1)).toContainText('Made of each photo’s own pixels');
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await page.goBack();
  await askOnOthers(page, 'gray-0.png');
  await ready();
  await play(2).click();
  await expect(notice(page, 'Played on 2 photos')).toBeVisible({
    timeout: 20_000,
  });
  const [first, dark, light] = await Promise.all(
    [0, 1, 2].map(async (i) => {
      const kept = await keptOf(page, `gray-${i}.png`);
      const of = (toolId: string) =>
        kept.find((step) => step.toolId === toolId)?.values;
      return { adjust: of('layer:adjust'), stamp: of('layer:bitmap') };
    }),
  );
  expect(Number(dark.adjust?.exposure)).toBeGreaterThan(
    Number(light.adjust?.exposure ?? 0),
  );
  const pixels = [first, dark, light].map(({ stamp }) => {
    expect(stamp).toBeDefined();
    return stamp?.asset ?? JSON.stringify(stamp);
  });
  expect(new Set(pixels).size).toBe(3);
});

test('nothing is cut or pokes out: long names, a hundred steps, narrow, dark, Korean', async ({
  page,
}) => {
  // A hundred steps are kept, and seen in six windows: 17 s with nothing else.
  test.slow();
  await page.goto('/');
  await importDrawn(page, [
    ...grays(120),
    { ...grays(90)[0], name: `${LONG_NAME}.png` },
  ]);
  await keepAction(
    page,
    Array.from({ length: 100 }, (_, i) =>
      i
        ? ['add_layer', { toolId: 'layer:text', values: { text: `${i}` } }]
        : [
            'add_layer',
            { toolId: 'layer:adjust', values: { exposure: 30 }, name: null },
          ],
    ),
    LONG_NAME,
  );
  await askOnOthers(page, 'gray-0.png');
  const { dialog, steps } = playing(page);
  await expect(steps).toHaveCount(100);
  await steps.nth(0).getByRole('button', { expanded: false }).first().click();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [1280, 820, 660]) {
      await page.setViewportSize({ width, height: 700 });
      await page.waitForTimeout(100);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `the dialog at ${width}, ${scheme}`);
    }
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.goto('/ko');
  await page.setViewportSize({ width: 900, height: 700 });
  await page
    .getByRole('list', { name: '최근' })
    .getByRole('button', { name: /^gray-0/ })
    .click({ button: 'right' });
  await page.getByRole('menuitem', { name: '액션 하기…' }).click();
  const korean = page.getByRole('dialog', { name: '액션' });
  await expect(korean).toBeVisible();
  await expect(korean.getByRole('listitem').first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the dialog in Korean');
});
