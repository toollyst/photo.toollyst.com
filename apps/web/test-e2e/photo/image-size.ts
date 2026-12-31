import type { Locator, Page } from '@playwright/test';
import { call } from '../engine/agent';
import { expect } from '../fixtures';
import { openAdd } from '../screens/add-sheet';

/*
 * Image size (S-34) for its desktop, tablet and phone tests: opening it
 * from the Add sheet, and the photo as it comes out.
 */

/** Opens it from the Add sheet's Images. */
export async function openImageSize(page: Page) {
  const sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: /^(Images|이미지)$/ }).click();
  await sheet
    .getByRole('button', { name: /^(Image size|이미지 크기)$/ })
    .click();
  await expect(sheet).toBeHidden();
  return sizeDialog(page);
}

export async function sizeDialog(page: Page) {
  const dialog = page.getByRole('dialog', {
    name: /^(Image size|이미지 크기)$/,
  });
  await expect(dialog).toBeVisible();
  return {
    dialog,
    width: dialog.getByRole('spinbutton', { name: /^(Width|너비)$/ }),
    height: dialog.getByRole('spinbutton', { name: /^(Height|높이)$/ }),
    scale: dialog.getByRole('spinbutton', { name: /^(Scale|배율)$/ }),
    ai: dialog.getByRole('button', { name: /^(AI detail|AI로 세부 살리기)$/ }),
    standard: dialog.getByRole('button', { name: /^(Standard|보통)$/ }),
    ratio: dialog.getByRole('button', { name: /^(Keep the ratio|비율 유지)$/ }),
    paper: dialog.getByRole('combobox', { name: /^(Paper|종이)$/ }),
    /** What it comes to: "640×400 becomes 1280×800". */
    result: dialog.locator('[data-result]'),
    print: dialog.locator('[data-print]'),
    /** The enlargement a paper asks for. */
    enlarge: dialog.getByRole('button', {
      name: /larger: \d+ dpi|키우면 \d+ dpi/,
    }),
    apply: dialog.getByRole('button', { name: /^(Apply|적용)$/ }),
    cancel: dialog.getByRole('button', { name: /^(Cancel|취소)$/ }),
  };
}

/**
 * How far the number in a field runs past it, px: a field cuts what it can't
 * hold and says nothing, and `expectNoCutText` doesn't read fields.
 */
export async function cutInField(field: Locator) {
  return field.evaluate((input) => input.scrollWidth - input.clientWidth);
}

/** The finished picture's size, and how the agent's check says it prints. */
export async function checked(page: Page, print: string | null = null) {
  const data = await call(page, 'check', { photoId: null, print }, 'ask');
  return data as {
    size: { width: number; height: number };
    print?: { dpi: number; verdict: string };
  };
}

/** Counts the times the model runtime is asked for: never when no model runs. */
export async function modelsAsked(page: Page) {
  const asked = { count: 0 };
  page.context().on('request', (request) => {
    if (/onnxruntime-web@|huggingface\.co/.test(request.url())) asked.count++;
  });
  return asked;
}

/** The photo's size steps as an agent reads them: tool and the values set. */
export async function sizeSteps(page: Page) {
  const data = await call(
    page,
    'get_photo',
    { photoId: null, detail: 'layers' },
    'ask',
  );
  const { canvas = [] } = data as {
    canvas?: { toolId: string; values?: Record<string, unknown> }[];
  };
  return canvas.map(({ toolId, values }) => ({ toolId, values }));
}
