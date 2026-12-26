import type { Locator, Page } from '@playwright/test';

import { expect, openWithPicker, photo, ui } from './fixtures';

/*
 * Helpers for the UI rules the review held the screens to (editor-polish
 * specs): how quiet text reads against what is behind it, how big a
 * finger's target is, and Home with a card in Recent.
 */

/** A name in Hangul as long as a camera's, two Latin letters wide each. */
export const LONG_HANGUL = `${'가나다라마바사아자차카타파하'.repeat(3)}.png`;

/**
 * Every visible text set in the quiet colour (`text-faint`) and its contrast
 * with what is behind it (WCAG's ratio). The background is the element's
 * own and its ancestors' colours laid over each other, up to the first that
 * is opaque; a picture behind (dots, gradients) is left out.
 */
export function faintTextContrasts(
  page: Page,
): Promise<{ text: string; ratio: number }[]> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('no canvas');
    /** Any CSS colour (oklch too) as sRGB 0–255 and alpha 0–1. */
    const rgba = (color: string): [number, number, number, number] => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = '#000';
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (
      top: [number, number, number, number],
      under: [number, number, number],
    ): [number, number, number] => [
      top[0] * top[3] + under[0] * (1 - top[3]),
      top[1] * top[3] + under[1] * (1 - top[3]),
      top[2] * top[3] + under[2] * (1 - top[3]),
    ];
    const luminance = ([r, g, b]: [number, number, number]) => {
      const [lr, lg, lb] = [r, g, b].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
    };
    const behind = (el: Element): [number, number, number] => {
      const layers: [number, number, number, number][] = [];
      for (let at: Element | null = el; at; at = at.parentElement) {
        const color = rgba(getComputedStyle(at).backgroundColor);
        if (color[3] > 0) layers.push(color);
        if (color[3] >= 0.999) break;
      }
      let under: [number, number, number] = [255, 255, 255];
      const last = layers.at(-1);
      if (last && last[3] >= 0.999) {
        under = [last[0], last[1], last[2]];
        layers.pop();
      }
      for (const layer of layers.reverse()) under = over(layer, under);
      return under;
    };
    const out: { text: string; ratio: number }[] = [];
    for (const el of document.querySelectorAll('.text-faint')) {
      const own = [...el.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.trim() ?? '')
        .join(' ')
        .trim();
      if (!own || !el.getClientRects().length) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || Number(style.opacity) === 0) {
        continue;
      }
      const background = behind(el);
      const ink = over(rgba(style.color), background);
      const [a, b] = [luminance(ink), luminance(background)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      out.push({
        text: own.slice(0, 40),
        ratio: Math.round(ratio * 100) / 100,
      });
    }
    return out;
  });
}

/**
 * Fails when a control a finger presses is less than 44 × 44 px (Apple's
 * and WCAG 2.5.5's target), naming each one that is.
 */
export async function expectFingerSized(controls: Record<string, Locator>) {
  const small: string[] = [];
  for (const [name, control] of Object.entries(controls)) {
    const all = await control.all();
    // A control that isn't there is no pass.
    if (!all.length) small.push(`${name} not found`);
    for (const each of all) {
      const box = await each.boundingBox();
      if (!box) {
        small.push(`${name} not shown`);
        continue;
      }
      if (box.width < 43.5 || box.height < 43.5) {
        small.push(
          `${name} ${Math.round(box.width)}×${Math.round(box.height)}`,
        );
      }
    }
  }
  expect(small).toEqual([]);
}

/**
 * Fails when a finger can't press `control` anywhere within 44 × 44 px
 * around its middle: a small icon may draw at its own size and take a
 * finger by an invisible ring (HelpTip, RT-118). Each point is asked of
 * the page as a tap would be (`elementFromPoint`).
 */
export async function expectFingerHit(control: Locator) {
  const missed = await control.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    const reach = 21.5;
    const points: [number, number][] = [
      [x - reach, y],
      [x + reach, y],
      [x, y - reach],
      [x, y + reach],
      [x - reach, y - reach],
      [x + reach, y + reach],
    ];
    return points
      .filter(([px, py]) => {
        const hit = document.elementFromPoint(px, py);
        return !(hit && (hit === el || el.contains(hit)));
      })
      .map(([px, py]) => `${Math.round(px - x)},${Math.round(py - y)}`);
  });
  expect(missed).toEqual([]);
}

/**
 * Null when a name in a box that scrolls (`scroller`) is whole to the eye:
 * all of it inside the box, or, when it outgrows the box, a scrollbar that
 * says there is more and scrolling that brings its first and last lines
 * into view. Else what is wrong. A box that scrolls with no scrollbar hides
 * the rest of the name (RT-85, RT-92).
 */
export function nameReach(scroller: Locator): Promise<string | null> {
  return scroller.evaluate((box) => {
    const range = document.createRange();
    range.selectNodeContents(box);
    const inView = (at: 'first' | 'last') => {
      const rects = [...range.getClientRects()].filter((r) => r.height > 0);
      const line = at === 'first' ? rects[0] : rects.at(-1);
      const shown = box.getBoundingClientRect();
      return (
        !!line &&
        line.top >= shown.top - 0.5 &&
        line.bottom <= shown.bottom + 0.5
      );
    };
    const before = box.scrollTop;
    box.scrollTop = 0;
    if (box.scrollHeight <= box.clientHeight + 0.5) {
      return inView('first') && inView('last') ? null : 'cut by the box';
    }
    const style = getComputedStyle(box);
    if (!/auto|scroll/.test(style.overflowY)) return 'cut by the box';
    if (style.scrollbarWidth === 'none') return 'scrolls with no scrollbar';
    const first = inView('first');
    box.scrollTop = box.scrollHeight;
    const last = inView('last');
    box.scrollTop = before;
    if (!first) return 'its first line never shows';
    if (!last) return 'its last line never shows';
    return null;
  });
}

/** Home with one photo in Recent, as kept after an edit. */
export async function homeWithRecent(page: Page, name: string) {
  await page.goto('/');
  await openWithPicker(page, [photo(name, 1600, 400)]);
  await page.keyboard.press('t');
  // The studio's name; on a phone only its mark, named the same.
  await ui(page).homeButton.click();
  await expect(ui(page).home).toBeVisible();
  return ui(page).recent.getByRole('button').first();
}

/**
 * Every text shown in `part` and the contrast (WCAG's ratio) its colour has
 * with what the screen shows behind it, a photo too: the pixels
 * under it with the text itself out of the way.
 */
export async function contrastsOnScreen(
  page: Page,
  part: Locator,
): Promise<{ text: string; ratio: number }[]> {
  const texts = await part.evaluate((root) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('no canvas');
    const found: {
      text: string;
      ink: number[];
      box: [number, number, number, number];
    }[] = [];
    const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
      const said = node.textContent?.trim();
      const own = node.parentElement;
      if (!said || !own?.checkVisibility({ visibilityProperty: true })) {
        continue;
      }
      // What waits for something else is faint on purpose.
      if (own.closest(':disabled, [aria-disabled="true"]')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const { left, top, width, height } = range.getBoundingClientRect();
      const inside = own.ownerDocument
        .elementsFromPoint(left + width / 2, top + height / 2)
        .some((each) => root.contains(each));
      if (!width || !height || !inside) continue;
      let faint = 1;
      for (let at: Element | null = own; at; at = at.parentElement) {
        faint *= Number(getComputedStyle(at).opacity);
      }
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = getComputedStyle(own).color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      found.push({
        text: said,
        ink: [r, g, b, (a / 255) * faint],
        box: [left, top, width, height],
      });
    }
    return found;
  });
  const hidden = await page.addStyleTag({
    content:
      '* { color: transparent !important; transition: none !important; }',
  });
  const image = (await page.screenshot()).toString('base64');
  await hidden.evaluate((style) => (style as HTMLStyleElement).remove());
  return page.evaluate(
    async ({ image, texts }) => {
      const bitmap = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${image}`)).blob(),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const scale = bitmap.width / window.innerWidth;
      const light = (rgb: number[]) => {
        const [r, g, b] = rgb.map((value) => {
          const c = value / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return texts.map(({ text, ink, box }) => {
        const [x, y, width, height] = box.map((each) => each * scale);
        const { data } = context.getImageData(
          Math.floor(x),
          Math.floor(y),
          Math.max(1, Math.ceil(width)),
          Math.max(1, Math.ceil(height)),
        );
        const ratios: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          const under = [data[i], data[i + 1], data[i + 2]];
          const drawn = under.map(
            (value, c) => ink[c] * ink[3] + value * (1 - ink[3]),
          );
          const [one, two] = [light(drawn), light(under)];
          ratios.push(
            (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05),
          );
        }
        // All of what is behind it but a sign its box touches.
        ratios.sort((a, b) => a - b);
        const ratio = ratios[Math.floor(ratios.length / 5)];
        return { text, ratio: Math.round(ratio * 100) / 100 };
      });
    },
    { image, texts },
  );
}
