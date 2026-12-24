import type { Page } from '@playwright/test';

import { expect, expectNoCutText, ui, wrappedLabels } from './fixtures';

/*
 * Walks the editor's parts for the rules every screen keeps (one-line
 * labels, nothing cut off), in English or Korean.
 */

/** Every wrapped label and cut-off text, collected as states go by. */
export function checker(page: Page) {
  const problems: string[] = [];
  const check = async (state: string) => {
    await page.waitForTimeout(150);
    for (const p of await wrappedLabels(page)) problems.push(`${state}: ${p}`);
    await expectNoCutText(page, state);
  };
  return { problems, check };
}

/** Each sheet, bar and menu of the editor, checked as it shows. */
export async function everyPartOfTheEditor(
  page: Page,
  check: (state: string) => Promise<void>,
) {
  const { dock, layers, layerRows, selectionBar, topBar, column } = ui(page);
  await check('editor');
  // The column beside the photo, or (a phone, an upright tablet) what
  // floats round it.
  const beside = await column.isVisible();

  // Add, each tab.
  await dock.getByRole('button', { name: /^Add|^추가/ }).click();
  const add = page.getByRole('dialog').first();
  const tabs = add.getByRole('tab');
  for (let tab = 0; tab < (await tabs.count()); tab++) {
    await tabs.nth(tab).click();
    await check(`add tab ${tab}`);
  }
  await page.keyboard.press('Escape');

  // Text and its bar, its font list and its ⋯ menu.
  await page.keyboard.press('t');
  await expect(selectionBar).toHaveAttribute('data-bar', 'text');
  await check('text bar');
  if (beside) {
    await column.getByRole('button', { name: /^(More|더 보기)$/ }).click();
  } else {
    await selectionBar.getByTitle(/^Font$|^글꼴$/).click();
    await check('font list');
    await page.keyboard.press('Escape');
    await selectionBar.getByRole('button').last().click();
  }
  await check('more menu');
  await page.keyboard.press('Escape');

  // A shape and its bar.
  await dock.getByRole('button', { name: /^Add|^추가/ }).click();
  await add.getByRole('tab').nth(1).click();
  await add.getByRole('tabpanel').getByRole('button').first().click();
  await expect(selectionBar).toHaveAttribute('data-bar', 'shape');
  await check('shape bar');

  // Adjust and Crop over the dock, then the photo's bar; beside the column,
  // every tool's options, then the photo's own values.
  if (beside) {
    for (const key of ['b', 'j']) {
      await page.keyboard.press(key);
      await check(`tool ${key}`);
    }
  } else {
    await dock.getByRole('button', { name: /^(Adjust|보정)$/ }).click();
    await check('adjust');
  }
  await page.keyboard.press('c');
  await check('crop');
  await page.keyboard.press('Escape');
  await expect(selectionBar).toHaveAttribute('data-bar', 'photo');
  await check('photo bar');

  // The stack with names, and its right-click menu.
  if (!beside) {
    await layers.getByRole('button').first().click();
    await check('layer names');
  }
  await layerRows.first().click({ button: 'right' });
  await check('layer menu');
  await page.keyboard.press('Escape');

  // Export, as a picture and as a project.
  await topBar.getByRole('button', { name: /^(Export|내보내기)$/ }).click();
  await check('export');
  await page.getByRole('dialog').getByRole('radio').last().click();
  await check('export a project');
  await page.keyboard.press('Escape');

  // Settings, each section.
  await topBar.getByRole('button', { name: /^(Settings|설정)$/ }).click();
  const settings = page.getByRole('dialog', { name: /^(Settings|설정)$/ });
  const sections = settings.getByRole('tab');
  for (let section = 0; section < (await sections.count()); section++) {
    await sections.nth(section).click();
    await check(`settings section ${section}`);
  }
  await page.keyboard.press('Escape');
}
