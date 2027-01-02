import type { Locator, Page } from '@playwright/test';
import type { Point } from '../engine/agent';
import { valuesOf } from '../engine/develop';
import { expect, openWithPicker, settle, type TestFile, ui } from '../fixtures';
import { onPhoto, openGroup, openValues } from '../screens/column';

/*
 * The develop panel (docs/build/items/S-10.md) for its tests in any window:
 * the photo's own light and color, a value in one place each, and the white
 * balance dropper.
 */

type Row = [name: string, toolId: string, key: string, value: unknown];

/** The panel's groups, in order, and in each its values: the name, the layer it is on, and one to set. */
export const GROUPS: Record<string, Row[]> = {
  Light: [
    ['Exposure', 'layer:adjust', 'exposure', 11],
    ['Contrast', 'layer:adjust', 'contrast', 12],
    ['Highlights', 'layer:tone', 'highlights', 13],
    ['Shadows', 'layer:tone', 'shadows', 14],
    ['Whites', 'layer:tone', 'whites', 15],
    ['Blacks', 'layer:tone', 'blacks', 16],
    ['Brightness', 'layer:adjust', 'brightness', 17],
  ],
  Color: [
    ['Temperature', 'layer:adjust', 'temperature', 21],
    ['Tint', 'layer:adjust', 'tint', 22],
    ['Vibrance', 'layer:adjust', 'vibrance', 23],
    ['Saturation', 'layer:adjust', 'saturation', 24],
  ],
  // Its strength comes with one: lut.spec.ts's.
  LUT: [],
  Effects: [
    ['Texture', 'layer:presence', 'texture', 31],
    ['Clarity', 'layer:presence', 'clarity', 32],
    ['Dehaze', 'layer:presence', 'dehaze', 33],
    ['Vignette', 'layer:vignette', 'amount', 34],
    ['Vignette size', 'layer:vignette', 'size', 35],
    ['Vignette softness', 'layer:vignette', 'softness', 36],
    ['Vignette roundness', 'layer:vignette', 'roundness', 37],
    ['Grain', 'layer:grain', 'amount', 38],
    ['Grain size', 'layer:grain', 'size', 2.5],
    ['Grain roughness', 'layer:grain', 'roughness', 39],
  ],
  Levels: [
    ['Black point', 'layer:levels', 'black', 31],
    ['Midtones', 'layer:levels', 'gamma', 1.25],
    ['White point', 'layer:levels', 'white', 232],
    ['Output black', 'layer:levels', 'outputBlack', 5],
    ['Output white', 'layer:levels', 'outputWhite', 250],
  ],
  // Its points are a graph's; its ranges have a view of their own.
  Curves: [['Refine saturation', 'layer:curve', 'refine', 64]],
  // One of its eight colors at a time; the others are color.spec.ts's.
  'Color mixer': [
    ['Red hue', 'layer:mixer', 'redHue', 51],
    ['Red saturation', 'layer:mixer', 'redSaturation', 52],
    ['Red luminance', 'layer:mixer', 'redLuminance', 53],
  ],
  // None until a color is picked.
  'Point color': [],
  'Color grading': [
    ['Shadows hue', 'layer:color-grading', 'shadowsHue', 61],
    ['Shadows saturation', 'layer:color-grading', 'shadowsSaturation', 62],
    ['Shadows luminance', 'layer:color-grading', 'shadowsLuminance', 63],
    ['Blending', 'layer:color-grading', 'blending', 64],
    ['Balance', 'layer:color-grading', 'balance', 65],
  ],
  Sharpness: [
    ['Sharpening', 'layer:sharpen', 'amount', 71],
    ['Radius', 'layer:sharpen', 'radius', 1.5],
    ['Detail', 'layer:sharpen', 'detail', 72],
    ['Masking', 'layer:sharpen', 'masking', 13],
    ['Threshold', 'layer:sharpen', 'threshold', 5],
  ],
  // The strength of AI noise reduction comes with its switch: noise.spec.ts's.
  Noise: [
    ['Luminance', 'layer:noise-reduction', 'luminance', 73],
    ['Color', 'layer:noise-reduction', 'color', 74],
    ['Luminance detail', 'layer:noise-reduction', 'luminanceDetail', 75],
    ['Luminance contrast', 'layer:noise-reduction', 'luminanceContrast', 76],
    ['Color detail', 'layer:noise-reduction', 'colorDetail', 77],
    ['Color smoothness', 'layer:noise-reduction', 'colorSmoothness', 78],
  ],
  // Its strength comes with its switch: shake.spec.ts's.
  Shake: [],
  // Its profile, and how much of it, come with a lens: lens-perspective.spec.ts's.
  Lens: [
    ['Distortion', 'layer:lens-correction', 'distortion', 11],
    ['Red/cyan fringe', 'layer:lens-correction', 'fringeRed', 12],
    ['Blue/yellow fringe', 'layer:lens-correction', 'fringeBlue', 13],
    ['Purple fringe', 'layer:lens-correction', 'purple', 14],
    ['Green fringe', 'layer:lens-correction', 'green', 15],
    ['Lens vignetting', 'layer:lens-correction', 'vignette', 16],
  ],
  // What the edges keep comes with it: edge-stretch.spec.ts's.
  Perspective: [
    ['Edge stretch', 'layer:lens-correction', 'projection', 23],
    ['Rotate', 'layer:lens-correction', 'rotate', 5],
    ['Vertical perspective', 'layer:lens-correction', 'vertical', 17],
    ['Horizontal perspective', 'layer:lens-correction', 'horizontal', 18],
    ['Aspect', 'layer:lens-correction', 'aspect', 19],
    ['Scale', 'layer:lens-correction', 'scale', 120],
    ['Offset across', 'layer:lens-correction', 'offsetX', 21],
    ['Offset down', 'layer:lens-correction', 'offsetY', 22],
  ],
  Calibration: [
    ['Shadows tint', 'layer:calibration', 'shadowsTint', 41],
    ['Red primary hue', 'layer:calibration', 'redHue', 42],
    ['Red primary saturation', 'layer:calibration', 'redSaturation', 43],
    ['Green primary hue', 'layer:calibration', 'greenHue', 44],
    ['Green primary saturation', 'layer:calibration', 'greenSaturation', 45],
    ['Blue primary hue', 'layer:calibration', 'blueHue', 46],
    ['Blue primary saturation', 'layer:calibration', 'blueSaturation', 47],
  ],
};
/** What a RAW has on its camera's data instead. */
const ON_CAMERA: Record<string, unknown> = {
  exposure: -1.5,
  temperature: 21,
  tint: 22,
};
export const RAW_GROUPS: typeof GROUPS = Object.fromEntries(
  Object.entries(GROUPS).map(([group, rows]) => [
    group,
    rows.map(
      ([name, toolId, key, value]): Row =>
        key in ON_CAMERA
          ? [name, 'layer:raw', key, ON_CAMERA[key]]
          : [name, toolId, key, value],
    ),
  ]),
);

export const panelOf = (page: Page) =>
  ui(page).column.getByRole('region', { name: /^(Light and color|빛과 색)$/ });

export const numberOf = (page: Page, name: string) =>
  panelOf(page).getByRole('spinbutton', { name, exact: true });

/** Whether a value waits for a RAW's camera data: nothing can be done with it. */
export const waits = (page: Page, key: string) =>
  panelOf(page)
    .locator(`input[role="spinbutton"][id$="-raw-${key}"]`)
    .evaluate((input) => !!input.closest('[inert]'));

/** Types a value into the panel. */
export async function fill(page: Page, name: string, value: number) {
  await numberOf(page, name).fill(String(value));
}

/** A value of the photo's own layer, as an agent reads it, comes to be. */
export const becomes = (page: Page, toolId: string, key: string) =>
  expect.poll(async () => (await valuesOf(page, toolId))?.[key], {
    message: `${toolId} ${key}`,
  });

/** Picks a profile from the grid that Light's own line opens, and closes it. */
export async function pickProfile(page: Page, name: string) {
  await panelOf(page)
    .getByRole('button', { name: /^Profile / })
    .click();
  const { column } = ui(page);
  await column.getByRole('gridcell', { name, exact: true }).click();
  await column.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(panelOf(page)).toBeVisible();
}

/** The slider of a value. */
export const sliderOf = (page: Page, name: string): Locator =>
  panelOf(page).getByRole('group', { name, exact: true });

/** Drags a value's slider from where it is to `to` of its track (0–1), in steps. */
export async function dragSlider(
  page: Page,
  name: string,
  to: number,
  { up = true, steps = 8 } = {},
) {
  const slider = sliderOf(page, name);
  await slider.scrollIntoViewIfNeeded();
  const thumb = await slider
    .locator('[data-slot="slider-thumb"]')
    .boundingBox();
  const track = await slider.boundingBox();
  if (!thumb || !track) throw new Error('not laid out');
  await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width * to, thumb.y + 4, { steps });
  if (up) await page.mouse.up();
}

/** Every group of the panel opened, and what is folded in them. */
export async function openEvery(page: Page, korean = false) {
  for (const name of korean
    ? [
        '빛',
        '색',
        'LUT',
        '효과',
        '레벨',
        '커브',
        '색 혼합',
        '포인트 색상',
        '컬러 그레이딩',
        '선명도',
        '노이즈',
        '카메라 보정',
      ]
    : Object.keys(GROUPS)) {
    await openGroup(page, name);
  }
  const folded = panelOf(page)
    .getByRole('button', { name: /^.+ (details|자세히)( |$)/, expanded: false })
    .first();
  while (await folded.count()) {
    await folded.click();
    await settle(page);
  }
}

/** What can be set in the panel, by name, in the order it is read. */
export const namesIn = async (part: Locator) =>
  [
    ...(await part.ariaSnapshot()).matchAll(
      /- (?:spinbutton|combobox|switch|group) "([^"]+)"/g,
    ),
  ]
    .map(([, name]) => name)
    // A slider's group has its number's name.
    .filter((name, i, all) => all.indexOf(name) === i);

/**
 * The groups and their values are the table's, in its order, none twice,
 * and each sets the layer the table says.
 */
export async function expectEveryValue(page: Page, groups: typeof GROUPS) {
  await openValues(page);
  await openEvery(page);
  const panel = panelOf(page);
  await expect(panel.locator('h3')).toHaveText(Object.keys(groups));
  for (const [group, rows] of Object.entries(groups)) {
    const part = panel.getByRole('region', { name: group, exact: true });
    const names = (await part.getByRole('spinbutton').all()).length;
    expect(names, group).toBe(rows.length);
    const listed = await namesIn(part);
    expect(
      listed.filter((name) => rows.some(([each]) => each === name)),
      group,
    ).toEqual(rows.map(([name]) => name));
  }
  for (const [name, toolId, key, value] of Object.values(groups).flat()) {
    await expect(numberOf(page, name), name).toHaveCount(1);
    await fill(page, name, Number(value));
    await becomes(page, toolId, key).toBe(value);
  }
}

export const open = (page: Page, file: TestFile) =>
  openWithPicker(page, [file]);

/** Takes the dropper from its button beside the white balance. */
export async function takeDropper(page: Page) {
  await openGroup(page, 'Color');
  await panelOf(page)
    .getByRole('button', { name: /^White balance dropper/ })
    .click();
}

export const dropper = (page: Page) => page.locator('[data-dropper]');
export const loupe = (page: Page) => page.locator('[data-loupe]');

/** The three numbers the loupe says. */
export const loupeColor = async (page: Page) =>
  ((await loupe(page).textContent()) ?? '').trim().split(' ').map(Number);

/** Moves the mouse over a place of the photo, and says what the loupe reads there. */
export async function readAt(page: Page, [x, y]: Point) {
  const at = await onPhoto(page, x, y);
  await page.mouse.move(at.x, at.y);
  await expect(loupe(page)).toBeVisible();
  return loupeColor(page);
}

export const pickAt = async (page: Page, [x, y]: Point) => {
  const at = await onPhoto(page, x, y);
  await page.mouse.click(at.x, at.y);
};

/** A key for the editor, not for the box that was typed in. */
export async function press(page: Page, key: string) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
  await page.keyboard.press(key);
}
export const undoOnce = (page: Page) => press(page, 'ControlOrMeta+z');
