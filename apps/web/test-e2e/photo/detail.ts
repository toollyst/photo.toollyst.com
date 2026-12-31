import type { Page } from '@playwright/test';
import { panelOf } from '../color/develop';
import { call } from '../engine/agent';
import { expect, settle, ui } from '../fixtures';
import { onPhoto, openGroup } from '../screens/column';

/*
 * Sharpness and Noise in the develop panel (docs/build/items/S-14.md), for
 * their tests in any window: the photo at 100 %, what the stage has on it
 * to the pixel, and the noise model at work.
 */

/** The button of a group that brings the photo to 100 %. */
export const at100 = (page: Page, group: 'Sharpness' | 'Noise' = 'Sharpness') =>
  panelOf(page)
    .getByRole('region', { name: group, exact: true })
    .getByRole('button', { name: 'View at 100%' });

/** Opens what is folded under a value. */
export async function openDetails(page: Page, name: string) {
  const more = panelOf(page).getByRole('button', {
    name: new RegExp(`^${name}`),
  });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await settle(page);
}

export async function goTo100(
  page: Page,
  group: 'Sharpness' | 'Noise' = 'Sharpness',
) {
  await openGroup(page, group);
  await at100(page, group).click();
  await expect(at100(page, group)).toHaveAttribute('aria-pressed', 'true');
}

/** Where the photo is on the screen, and how large it is shown. */
export const photoBox = async (page: Page) => {
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  return box;
};

/**
 * Keeps what the stage has drawn now, under a name (`offBy`): of a photo
 * with a layer, whose pixels are the engine's. The one on top, once it is
 * drawn: a canvas is 300 × 150 till then.
 */
export async function keepStage(page: Page, name: string) {
  await page.waitForFunction((name) => {
    const canvas = [
      ...document.querySelectorAll<HTMLCanvasElement>(
        '[data-stage] canvas[role="img"]',
      ),
    ].at(-1);
    if (!canvas || (canvas.width === 300 && canvas.height === 150)) return;
    const image = canvas
      .getContext('2d')
      ?.getImageData(0, 0, canvas.width, canvas.height);
    const host = window as unknown as Kept;
    if (image) host.__stage = { ...host.__stage, [name]: image };
    return !!image;
  }, name);
}

type Kept = { __stage?: Record<string, ImageData> };

/** How far two of those are apart: the mean and the most of 255, and how much of them the pixels that differ are. */
export const offBy = (page: Page, a: string, b: string) =>
  page.evaluate(
    ([a, b]) => {
      const kept = (window as unknown as Kept).__stage ?? {};
      const [one, two] = [kept[a], kept[b]];
      if (one.width !== two.width || one.height !== two.height) {
        throw new Error(
          `of two sizes: ${one.width} × ${one.height}, ${two.width} × ${two.height}`,
        );
      }
      let sum = 0;
      let most = 0;
      let differ = 0;
      for (let i = 0; i < one.data.length; i += 4) {
        let off = 0;
        for (const c of [0, 1, 2]) {
          const by = Math.abs(one.data[i + c] - two.data[i + c]);
          sum += by;
          off = Math.max(off, by);
        }
        most = Math.max(most, off);
        if (off) differ++;
      }
      const count = one.data.length / 4;
      return { mean: sum / (count * 3), most, differ: differ / count };
    },
    [a, b],
  );

/** Photo pixels pan under the hand by `dx`, `dy` of the screen. */
export async function pan(page: Page, dx: number, dy: number) {
  const box = page.viewportSize();
  if (!box) throw new Error('no window');
  const [x, y] = [box.width * 0.35, box.height * 0.5];
  await page.keyboard.down('Space');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Space');
}

/** The part of the photo on the stage, 0–1 of it. */
export async function shownPart(page: Page) {
  const photo = await photoBox(page);
  const stage = await page.locator('[data-stage]').first().boundingBox();
  if (!stage) throw new Error('no stage');
  const at = (v: number, from: number, size: number) =>
    Math.min(1, Math.max(0, (v - from) / size));
  return {
    left: at(stage.x, photo.x, photo.width),
    right: at(stage.x + stage.width, photo.x, photo.width),
    top: at(stage.y, photo.y, photo.height),
    bottom: at(stage.y + stage.height, photo.y, photo.height),
  };
}

/** What goes on over the stage: AI noise reduction, how far it is, and its Stop. */
export const pill = (page: Page) => page.locator('[data-long-layer="stage"]');

export const aiNoise = (page: Page) =>
  panelOf(page).getByRole('switch', {
    name: /^(AI noise reduction|AI 노이즈 제거)$/,
  });

/** Puts a layer on as an agent does, the photo selected after as before: its own values stay in the column. */
export async function add(
  page: Page,
  toolId: string,
  values: Record<string, unknown> | null = null,
) {
  const { stepId } = (await call(page, 'add_layer', {
    photoId: null,
    toolId,
    values,
    layerId: null,
  })) as { stepId: string };
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  return stepId;
}

export { onPhoto };
