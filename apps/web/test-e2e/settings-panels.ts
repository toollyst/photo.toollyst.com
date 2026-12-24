import type { Locator, Page } from '@playwright/test';

import { call, standInLibRaw } from './engine/agent';
import {
  callTool,
  expect,
  expectNoCutText,
  openWithPicker,
  photo,
  settle,
  stubEveryModel,
  test,
  ui,
  wrappedLabels,
} from './fixtures';

/*
 * All settings of any layer, for its desktop, tablet and phone tests: every
 * kind put on by an agent and selected, so the panel left open shows it.
 */

export const add = async (
  page: Page,
  toolId: string,
  values: Record<string, unknown> | null = null,
) =>
  (await call(page, 'add_layer', {
    photoId: null,
    toolId,
    values,
    layerId: null,
  })) as { stepId: string; layerId?: string };

export const select = (page: Page, id: string) =>
  call(page, 'select', { photoId: null, id });

/**
 * The settings, whatever layer they are of: the column's values, or the
 * panel over the photo without one (a sheet on a phone).
 */
export const panelOf = (page: Page) =>
  page
    .locator('[data-column] [data-bar]')
    .or(page.getByRole('dialog').filter({ has: page.locator('section') }));

/** Every setting of what is selected in view: from its bar's ⋯, or there already. */
export async function openSettings(page: Page) {
  const { selectionBar, column } = ui(page);
  if (await column.isVisible()) return settle(page);
  await selectionBar.getByRole('button', { name: /^(More|더 보기)$/ }).click();
  await page
    .getByRole(/** a menu, or a phone's sheet */ 'menuitem', {
      name: /^(All settings|모든 설정)$/,
    })
    .or(page.getByRole('button', { name: /^(All settings|모든 설정)$/ }))
    .click();
  await expect(panelOf(page)).toBeVisible();
  // The menu's own Escape and focus are over.
  await settle(page);
}

/** What pokes out of the panel's own scroll, or over the control beside it. */
const misplaced = (panel: Locator) =>
  panel.evaluate((root) => {
    const scroller = [root, ...root.querySelectorAll('div')].find((each) =>
      /auto|scroll/.test(getComputedStyle(each).overflowY),
    );
    if (!scroller) return ['the panel has no scroll of its own'];
    const out: string[] = [];
    if (scroller.scrollWidth > scroller.clientWidth) {
      out.push(`${scroller.scrollWidth} px in ${scroller.clientWidth} px`);
    }
    const inside = scroller.getBoundingClientRect();
    const words = (el: Element) =>
      (
        el.getAttribute('aria-label') ??
        el.textContent?.trim() ??
        el.tagName
      ).slice(0, 40);
    for (const el of scroller.querySelectorAll(
      'label, input, select, textarea, button, output',
    )) {
      const box = el.getBoundingClientRect();
      // Hidden for the eye: a slider's own input, a color's oversized one.
      if (box.width < 2 || el.matches('[type="color"], [type="range"]')) {
        continue;
      }
      if (box.left < inside.left - 1 || box.right > inside.right + 1) {
        out.push(`${words(el)} goes past the panel`);
      }
    }
    for (const label of scroller.querySelectorAll('label')) {
      const name = label.getBoundingClientRect();
      const row = label.parentElement?.parentElement;
      for (const el of row?.querySelectorAll(
        'input:not([type="range"]), select, textarea, button',
      ) ?? []) {
        if (label.parentElement?.contains(el)) continue;
        const box = el.getBoundingClientRect();
        const sameLine = box.top < name.bottom - 1 && name.top < box.bottom - 1;
        if (box.width > 1 && sameLine && box.left < name.right) {
          out.push(`${words(label)} runs into ${words(el)}`);
        }
      }
    }
    // Everything can be reached: the last thing in it, scrolled to the end.
    scroller.scrollTop = scroller.scrollHeight;
    const last = scroller.lastElementChild?.getBoundingClientRect();
    const end = scroller.getBoundingClientRect();
    if (last && last.bottom > end.bottom + 1) {
      out.push(`${Math.round(last.bottom - end.bottom)} px under the end`);
    }
    if (end.bottom > window.innerHeight + 1) out.push('the end is off screen');
    scroller.scrollTop = 0;
    return out;
  });

/**
 * Values a box of the panel shows only in part, or not at all: its text is
 * wider than the room inside it (`expectNoCutText` reads no input).
 */
const cutValues = (panel: Locator) =>
  panel.evaluate((root) => {
    const pen = document.createElement('canvas').getContext('2d');
    if (!pen) return ['no canvas to measure with'];
    const out: string[] = [];
    for (const input of root.querySelectorAll('input')) {
      if (!['number', 'text'].includes(input.type)) continue;
      const style = getComputedStyle(input);
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const shown = input.value || input.placeholder;
      const text =
        input.value && style.textTransform === 'uppercase'
          ? shown.toUpperCase()
          : shown;
      const needs = pen.measureText(text).width;
      const room =
        input.getBoundingClientRect().width -
        Number.parseFloat(style.borderLeftWidth) -
        Number.parseFloat(style.borderRightWidth) -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight);
      // A number's own arrows take room too, where there is a mouse.
      if (needs > room + 0.5 || input.scrollWidth > input.clientWidth + 1) {
        const name = input.getAttribute('aria-label') ?? input.id;
        out.push(
          `${name}: "${shown}" needs ${Math.ceil(needs)} px of ${Math.floor(room)}`,
        );
      }
    }
    return out;
  });

/** Every kind of layer, as an agent's help lists them. */
async function kindsOf(page: Page) {
  const { text } = await callTool(page, 'help', { topic: 'layers' }, 'ask');
  const kinds = [...new Set(text.match(/\blayer:[a-z-]+[a-z]/g))].sort();
  expect(kinds.length).toBeGreaterThanOrEqual(115);
  return kinds;
}
/** RAW is developed again from a RAW photo's own file. */
const RAW = 'layer:raw';
const PARTS = 4;

/**
 * A test per quarter of the kinds and language: each kind opened as it
 * comes and with every group open, nothing cut, wrapped, past the panel or
 * out of reach. Console errors fail it (`fixtures`).
 */
export function everyPanel(where: string) {
  for (const [path, language] of [
    ['/', 'English'],
    ['/ko', 'Korean'],
  ] as const) {
    for (let part = 0; part < PARTS; part++) {
      test(`every layer’s settings open whole, ${where}, in ${language} (${part + 1} of ${PARTS})`, async ({
        page,
      }) => {
        test.setTimeout(240_000);
        await standInLibRaw(
          page,
          300,
          200,
          Array.from({ length: 300 * 200 * 3 }, () => 13_000),
        );
        await stubEveryModel(page);
        await page.goto(path);
        await openWithPicker(page, [
          part === 0
            ? {
                name: 'scene.arw',
                mimeType: 'image/x-raw',
                buffer: Buffer.from('not really a raw'),
              }
            : photo('photo.png', 640, 400),
        ]);
        const kinds = (await kindsOf(page)).filter(
          (_, index) => index % PARTS === part,
        );
        const mine =
          part === 0
            ? [RAW, ...kinds.filter((kind) => kind !== RAW)]
            : kinds.filter((kind) => kind !== RAW);
        const problems: string[] = [];
        let opened = false;
        for (const toolId of mine) {
          const { stepId, layerId } = await add(page, toolId);
          await select(page, stepId);
          if (!opened) await openSettings(page);
          opened = true;
          const panel = panelOf(page);
          // This layer's: every control's id has its step's.
          await expect(panel.locator(`[data-step="${stepId}"]`)).toBeVisible();
          // On a phone the sheet closed with the layer before, and rises again.
          await settle(page);
          const look = async (state: string) => {
            const said = [
              ...(await misplaced(panel)),
              ...(await cutValues(panel)),
              ...(await wrappedLabels(page)),
            ];
            problems.push(
              ...said.map((what) => `${toolId}, ${state}: ${what}`),
            );
            await expectNoCutText(page, `${toolId}, ${state}`);
          };
          await look('as it comes');
          const folded = panel.locator('h3 button[aria-expanded="false"]');
          while (await folded.count()) await folded.first().click();
          await look('all open');
          await call(page, 'remove', { photoId: null, id: layerId ?? stepId });
        }
        expect(problems).toEqual([]);
      });
    }
  }
}
