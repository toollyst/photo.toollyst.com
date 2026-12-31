import { call } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import {
  clips,
  frames,
  openMotion,
  panel,
  playhead,
  poseBox,
  savedAs,
  trackNow,
  withPost,
} from './motion';

/** The timeline and the frames with a finger: everything in reach, nothing cut, the photo in sight. */
export function motionWithFinger() {
  test('a layer is made to move with a finger, and is seen to', async ({
    page,
  }) => {
    const [id] = await withPost(page, 2);
    await openMotion(page);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the timeline');
    await clips(page).nth(2).tap();
    const add = panel(page).getByRole('button', { name: 'Add motion' });
    await expectFingerSized({
      play: panel(page).getByRole('button', { name: 'Play' }),
      add,
      close: panel(page).getByRole('button', { name: 'Close' }),
    });
    await add.tap();
    const choices = page.getByRole('dialog', { name: 'Add motion' });
    // As large as it is once it is open.
    await choices.evaluate((opened) =>
      Promise.all(
        opened.getAnimations({ subtree: true }).map(({ finished }) => finished),
      ),
    );
    await expectNoCutText(page, 'the movements');
    const rise = choices
      .getByRole('group', { name: 'Comes in' })
      .getByRole('button', { name: 'Rise' });
    await expectFingerSized({ rise });
    await rise.tap();
    // With no hover before it, it plays once it is on.
    await expect
      .poll(async () =>
        Number(await playhead(page).getAttribute('aria-valuenow')),
      )
      .toBeGreaterThan(0.3);
    expect((await trackNow(page, id))?.keys?.y).toHaveLength(2);
    await page.keyboard.press('Escape');
    await expect(choices).toBeHidden();
    await panel(page).getByRole('button', { name: 'Pause' }).tap();
    await expect(poseBox(page)).toBeVisible();

    // The moment shown goes where the ruler is touched.
    const ruler = await playhead(page).boundingBox();
    if (!ruler) throw new Error('no ruler');
    await playhead(page).tap({ position: { x: ruler.width / 2, y: 10 } });
    const at = Number(await playhead(page).getAttribute('aria-valuenow'));
    expect(at).toBeGreaterThan(1.5);
    expect(at).toBeLessThan(3.5);
    await expectNoHorizontalOverflow(page);
    await panel(page).getByRole('button', { name: 'Close' }).tap();
    await expect(panel(page)).toHaveCount(0);
  });

  test('frames are made and saved with a finger', async ({ page }) => {
    const [id] = await withPost(page, 1);
    await openMotion(page);
    await panel(page)
      .getByRole('button', { name: 'Frames', exact: true })
      .tap();
    const add = panel(page).getByRole('button', { name: 'Add a frame' });
    await add.tap();
    await add.tap();
    await expect(frames(page)).toHaveCount(3);
    await call(page, 'select', { photoId: null, id, same: null });
    await panel(page).getByRole('button', { name: 'Hide in this frame' }).tap();
    await panel(page).getByRole('button', { name: 'Earlier' }).tap();
    await expect(frames(page).nth(1)).toHaveAttribute('aria-current', 'true');
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the frames');
    const { file } = await savedAs(page, /^GIF/);
    expect(file.subarray(0, 6).toString()).toBe('GIF89a');
  });
}
