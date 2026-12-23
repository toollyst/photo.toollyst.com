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
  const { dock, layers, layerRows, selectionBar, topBar } = ui(page);
  await check('editor');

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
  await selectionBar.getByTitle(/^Font$|^글꼴$/).click();
  await check('font list');
  await page.keyboard.press('Escape');
  // Open before Escape, gone after it: a menu still opening misses the key,
  // and then covers everything under it.
  const menu = page.getByRole('menu');
  await selectionBar.getByRole('button').last().click();
  await expect(menu).toBeVisible();
  await check('more menu');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  // A shape and its bar.
  await dock.getByRole('button', { name: /^Add|^추가/ }).click();
  await add.getByRole('tab').nth(1).click();
  await add.getByRole('tabpanel').getByRole('button').first().click();
  await expect(selectionBar).toHaveAttribute('data-bar', 'shape');
  await check('shape bar');

  // Adjust and Crop over the dock, then the photo's bar.
  await dock.getByRole('button', { name: /^(Adjust|보정)$/ }).click();
  await check('adjust');
  await page.keyboard.press('c');
  await check('crop');
  await page.keyboard.press('Escape');
  await expect(selectionBar).toHaveAttribute('data-bar', 'photo');
  await check('photo bar');

  // The stack with names, and its right-click menu.
  await layers.getByRole('button').first().click();
  await check('layer names');
  await layerRows.first().click({ button: 'right' });
  await expect(menu).toBeVisible();
  await check('layer menu');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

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
