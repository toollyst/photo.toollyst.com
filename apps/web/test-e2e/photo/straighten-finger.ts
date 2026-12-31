import { front } from '@photo/engine/testing';
import { openImage, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { type Sliders, scenePhoto } from '../retouch/building-photo';
import {
  closeValues,
  openGroup,
  openValues,
  pickStep,
} from '../screens/column';
import {
  lensOf,
  openOldUpright,
  pressWay,
  saidIn,
  slidersOf,
} from './straighten';

/*
 * The buttons that straighten a photo by themselves, under a finger, for
 * the tablet's and the phone's tests: in the perspective group and on a
 * Lens correction of its own.
 */

const WORDS = {
  '/': {
    group: 'Perspective',
    ways: ['Auto', 'Horizon', 'Upright', 'Full', 'Draw lines'],
    off: 'Turn off',
    only: 'Only its walls',
  },
  '/ko': {
    group: '원근',
    ways: ['자동', '수평', '수직 맞추기', '전체', '선 긋기'],
    off: '끄기',
    only: '벽만 세웠습니다',
  },
} as const;

export function straightenByFinger() {
  for (const path of ['/', '/ko'] as const) {
    test(`the buttons are a finger’s size, on whole lines, light and dark: ${path}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      const { group: name, ways, off, only } = WORDS[path];
      const by: Sliders = [1, 36, 30];
      await start(page, path);
      await openImage(page, scenePhoto(front, by));
      const group = await openGroup(page, name);
      const { column } = ui(page);
      const named = (each: string) =>
        column.getByRole('button', { name: each, exact: true });
      const whole = async (names: readonly string[], where: string) => {
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme });
          await expectFingerSized(
            Object.fromEntries(names.map((each) => [each, named(each)])),
          );
          await expectNoCutText(page, `${where} ${colorScheme}`);
          await expectNoHorizontalOverflow(page);
          expect(await wrappedLabels(page), where).toEqual([]);
        }
      };
      const three = [ways[0], ways[2], ways[3]];
      await whole([...three, ways[4]], 'the group');
      const tops = new Set<number>();
      for (const each of three) {
        const box = await group
          .getByRole('button', { name: each, exact: true })
          .boundingBox();
        if (box) tops.add(Math.round(box.y));
      }
      expect(tops.size, 'the three are on one line').toBe(1);

      await group.getByRole('button', { name: ways[0], exact: true }).tap();
      await expect(saidIn(group)).toContainText(only, {
        timeout: 20_000,
      });
      expect((await slidersOf(page)).horizontal).toBe(0);
      await whole(three, 'what it says');
      await closeValues(page);

      // A Lens correction with an Upright of before on, by its own row.
      await openOldUpright(page, scenePhoto(front, by), 'auto');
      await pickStep(page, String((await lensOf(page))?.stepId));
      await openValues(page);
      await whole([...ways, off], 'an Upright of before');
      await pressWay(column, ways[3]);
      expect((await slidersOf(page)).upright).toBe('off');
      expect((await slidersOf(page)).horizontal).toBeGreaterThan(25);
      await expect(named(off)).toHaveCount(0);
    });
  }
}
