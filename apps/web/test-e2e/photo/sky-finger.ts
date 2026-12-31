import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  notBusy,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { steps } from '../screens/add-sheet';
import { openValues } from '../screens/column';
import { fitPart, fitsOn, openRoom } from './cut-out';
import { NIGHT, openSkies, SUNSET, skyPart } from './sky';

const WORDS = {
  '/': {
    all: 'All features',
    mirror: 'Mirrored',
    horizon: 'To the horizon',
    fit: 'All at once',
    shadow: 'Shadow on the ground',
    end: 'Where the shadow ends',
  },
  '/ko': {
    all: '모든 기능',
    mirror: '좌우 뒤집기',
    horizon: '지평선에 맞추기',
    fit: '한 번에',
    shadow: '바닥의 그림자',
    end: '그림자의 끝',
  },
} as const;

/** Its words all there, on one line each, in both themes. */
async function reads(page: Page) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expectNoCutText(page, colorScheme);
    await expectNoHorizontalOverflow(page);
    expect(await wrappedLabels(page)).toEqual([]);
  }
}

/** Another sky, and a picture made to belong, under a finger: for the tablet's and the phone's tests. */
export function skiesByFinger() {
  for (const path of ['/', '/ko'] as const) {
    const words = WORDS[path];

    test(`a sky is chosen and set by a finger, light and dark: ${path}`, async ({
      page,
    }) => {
      const { skies } = await openSkies(page, {
        skies: [SUNSET, NIGHT],
        path,
      });
      const column = await openValues(page);
      const feature = column.locator('[data-feature="sky-replacement"]');
      if (!(await feature.isVisible())) {
        await column.getByRole('button', { name: words.all }).tap();
      }
      await feature.tap();
      const choices = ui(page).column.locator('[data-sky-choices]');
      await expect(choices).toBeVisible();
      await reads(page);
      await choices.locator(`[data-reference="${skies[0]}"]`).tap();
      await notBusy(page, { timeout: 20_000 });
      await openValues(page);
      const part = skyPart(page);
      await expect(part).toBeVisible();
      await expectFingerSized({
        mirror: part.getByRole('button', { name: words.mirror }),
        horizon: part.getByRole('button', { name: words.horizon }),
      });
      await part.getByRole('button', { name: words.mirror }).tap();
      await expect(
        part.getByRole('button', { name: words.mirror }),
      ).toHaveAttribute('aria-pressed', 'true');
      await reads(page);
    });

    test(`a picture is fitted to what is behind it by a finger, light and dark: ${path}`, async ({
      page,
    }) => {
      await openRoom(page, undefined, path);
      const part = await fitPart(page);
      const all = part.getByRole('button', { name: words.fit });
      await expectFingerSized({ all });
      await all.tap();
      await expect
        .poll(() => fitsOn(page))
        .toEqual(['harmonize', 'match-grain', 'light-wrap']);
      await part.getByRole('switch', { name: words.shadow }).tap();
      await expect
        .poll(async () =>
          (await steps(page)).some(
            ({ toolId }) => toolId === 'layer:cast-shadow',
          ),
        )
        .toBe(true);
      await reads(page);
      await settle(page);
      await expect(
        ui(page).editor.getByRole('button', { name: words.end }),
      ).toBeAttached();
    });
  }
}
