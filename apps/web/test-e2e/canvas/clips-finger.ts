import { newCanvas, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  stubMedia,
  test,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { file, film, put, sound } from './films';
import { clips, openMotion, panel, playhead } from './motion';

/** Clips with a finger: put on, cut, set, and taken off, everything in reach. */
export function clipsWithFinger() {
  test('a video and a sound are put on, cut, set and taken off with a finger', async ({
    page,
  }) => {
    await stubMedia(page);
    await start(page);
    await newCanvas(page, 640, 640, '#f4efe6', 'Film');
    await openMotion(page);
    await put(
      page,
      file('film.mp4', await film(page)),
      file('tone.wav', await sound(page, 'wav', [2, 0, 1])),
    );
    await expect(clips(page)).toHaveCount(3);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the timeline');

    const ruler = await playhead(page).boundingBox();
    const bar = await clips(page).nth(1).boundingBox();
    if (!ruler || !bar) throw new Error('nothing there');
    await clips(page).nth(1).tap();
    await playhead(page).tap({
      position: { x: bar.x - ruler.x + bar.width / 2, y: 10 },
    });
    const split = panel(page).getByRole('button', { name: 'Split here' });
    const set = panel(page).getByRole('button', { name: 'Clip', exact: true });
    const off = panel(page).getByRole('button', { name: 'Take the clip off' });
    await expectFingerSized({ split, set, off });
    await split.tap();
    await expect(clips(page)).toHaveCount(4);

    await set.tap();
    const values = page.getByRole('dialog', { name: 'Clip' });
    await values.evaluate((opened) =>
      Promise.all(
        opened.getAnimations({ subtree: true }).map(({ finished }) => finished),
      ),
    );
    await expectNoCutText(page, 'the clip’s values');
    const twice = values.getByRole('button', { name: '2×' });
    await expectFingerSized({ twice });
    await twice.tap();
    await expect(twice).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(values).toBeHidden();
    await off.tap();
    await expect(clips(page)).toHaveCount(3);
    await expectNoHorizontalOverflow(page);
  });
}
