import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { fitted, openStretched, pressFit, projectionOf } from './edge-stretch';
import { GROUPS, groupPhoto } from './group-photo';

const WORDS = {
  '/': { group: 'Perspective', fit: 'Fit to faces', keep: 'Round faces' },
  '/ko': { group: '원근', fit: '얼굴에 맞추기', keep: '둥근 얼굴' },
} as const;

/** The same under a finger, for the tablet's and the phone's tests. */
export function edgeStretchByFinger() {
  for (const path of ['/', '/ko'] as const) {
    test(`edges are fitted to faces by a finger, light and dark: ${path}`, async ({
      page,
    }) => {
      const { group: name, fit, keep } = WORDS[path];
      const group = await openStretched(
        page,
        groupPhoto({ heads: GROUPS.corner }),
        { path, group: name },
      );
      await pressFit(page, fit);
      expect(await projectionOf(page)).toBeGreaterThan(0);
      await expect(fitted(group)).toContainText(keep);
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await expectFingerSized({
          fit: group.getByRole('button', { name: fit, exact: true }),
        });
        await expectNoCutText(page, colorScheme);
        await expectNoHorizontalOverflow(page);
        expect(await wrappedLabels(page)).toEqual([]);
      }
    });
  }
}
