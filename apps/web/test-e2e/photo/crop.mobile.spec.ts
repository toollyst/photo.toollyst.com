import type { Page } from '@playwright/test';
import { addLayer, openImage, photoOf, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  photo,
  settle,
  test,
  ui,
} from '../fixtures';
import { expectFingerHit, expectFingerSized } from '../polish';
import { takePhotoTool } from '../screens/column';
import { photoBox, type XY } from '../selection/area-draw';

/*
 * The crop on a phone (360 × 560, the smallest): its frame under a finger,
 * with what it hides shown large, and every option in its sheet.
 */

test.use({ viewport: { width: 360, height: 560 } });

const stage = (page: Page) => page.locator('[data-crop-stage]');
const handle = (page: Page, at: number) =>
  stage(page).locator(`[data-crop-handle="${at}"]`);
const CORNERS = [0, 2, 4, 6];
const SIDES = [1, 3, 5, 7];

type Crop = {
  area: { x: number; y: number; width: number; height: number };
  aspect: string;
};
/** What the photo is cropped to; all of it while it has no crop. */
const cropOf = async (page: Page): Promise<Crop> => {
  const { canvas = [] } = (await photoOf(page, null, 'layers')) as {
    canvas?: { toolId: string; values: Partial<Crop> }[];
  };
  const values = canvas.find(({ toolId }) => toolId === 'layer:crop')?.values;
  return {
    area: { x: 0, y: 0, width: 1, height: 1 },
    aspect: 'free',
    ...values,
  };
};

async function take(page: Page, name = 'Crop') {
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
  await takePhotoTool(page, name);
  await expect(stage(page)).toBeVisible();
  await settle(page);
}

/** Drags a handle by a finger to a place of the photo; the loupe is over it on the way. */
async function drag(page: Page, at: number, [x, y]: XY) {
  const device = await page.context().newCDPSession(page);
  const touch = (type: string, points: { x: number; y: number }[]) =>
    device.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: points,
    });
  const box = await handle(page, at).boundingBox();
  const room = await stage(page).boundingBox();
  if (!box || !room) throw new Error('not laid out');
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  // Where it is pressed is beside its corner: that goes as far as the finger.
  const dot = await handle(page, at).locator('span').boundingBox();
  if (!dot) throw new Error('not laid out');
  const end = {
    x: from.x + room.x + room.width * x - dot.x - dot.width / 2,
    y: from.y + room.y + room.height * y - dot.y - dot.height / 2,
  };
  await touch('touchStart', [from]);
  for (let i = 1; i <= 5; i++) {
    await touch('touchMove', [
      {
        x: from.x + ((end.x - from.x) * i) / 5,
        y: from.y + ((end.y - from.y) * i) / 5,
      },
    ]);
  }
  await expect(page.locator('[data-loupe]')).toBeVisible();
  await page.waitForTimeout(150);
  await touch('touchMove', [end]);
  await touch('touchEnd', []);
  await expect(page.locator('[data-loupe]')).toHaveCount(0);
}

test('the frame goes with a finger, or by a press and another, and no two of its handles are over each other', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 900, 600));
  await take(page);
  await drag(page, 4, [0.8, 0.8]);
  await expect
    .poll(async () => Math.abs((await cropOf(page)).area.width - 0.8))
    .toBeLessThan(0.02);
  await expectFingerSized({
    handles: stage(page).locator('[data-crop-handle]:visible'),
  });
  for (const at of [...CORNERS, ...SIDES]) {
    await expectFingerHit(handle(page, at));
  }

  // Pressed, and pressed where it goes.
  await handle(page, 4).tap();
  await expect(handle(page, 4)).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(450);
  const room = await stage(page).boundingBox();
  if (!room) throw new Error('not laid out');
  await page.touchscreen.tap(
    room.x + room.width * 0.2,
    room.y + room.height * 0.25,
  );
  await expect(handle(page, 4)).toHaveAttribute('aria-pressed', 'false');
  // Small now: its sides have none, its corners are pressed apart.
  for (const at of SIDES) await expect(handle(page, at)).toBeHidden();
  for (const at of CORNERS) await expectFingerHit(handle(page, at));
});

for (const korean of [false, true]) {
  test(`every option is in the sheet, none cut, the photo as large as it was${korean ? ': Korean' : ''}`, async ({
    page,
  }) => {
    await start(page, korean ? '/ko' : '/');
    await openImage(page, photo('photo.png', 900, 600));
    await take(page, korean ? '자르기' : 'Crop');
    const sheet = ui(page).column.getByRole('region', {
      name: korean ? '자르기' : 'Crop',
      exact: true,
    });
    const at = await photoBox(page);
    // 3:2 fills the phone's width with the sheet up.
    expect(at.width).toBeGreaterThan(320);
    await expect(sheet.getByRole('button').first()).toBeVisible();
    await expectNoCutText(page, 'Crop');
    await expectNoHorizontalOverflow(page);
    await expectFingerSized({
      options: sheet.locator('button:visible, [role="slider"]:visible'),
    });
    await sheet
      .getByRole('button', {
        name: korean ? '다른 비율과 안내선' : 'More shapes and guides',
      })
      .tap();
    await settle(page);
    // In place of the rest: the photo stays as large.
    expect(await photoBox(page)).toEqual(at);
    await expectNoCutText(page, 'Crop, more');
    await expectNoHorizontalOverflow(page);
    await sheet.getByRole('button', { name: 'A4' }).tap();
    await expect.poll(async () => (await cropOf(page)).aspect).toBe('297:210');
    const guides = sheet.getByRole('toolbar', {
      name: korean ? '구도 안내선' : 'Composition guide',
    });
    await guides
      .getByRole('button', { name: korean ? '황금 나선' : 'Golden spiral' })
      .tap();
    const guide = page.locator('[data-guide]');
    await expect(guide).toHaveAttribute('data-guide', 'spiral');
    // Pressed again it turns: its line has no room for a button of that.
    await guides
      .getByRole('button', { name: korean ? /^황금 나선/ : /^Golden spiral/ })
      .tap();
    await expect(guide).toHaveAttribute('data-way', '1');
    // There is more under them, and some of it is seen.
    const typed = await sheet.getByRole('spinbutton').first().boundingBox();
    const under = await sheet
      .getByRole('button', { name: korean ? '자동 수평' : 'Auto level' })
      .boundingBox();
    expect((under?.y ?? 0) - (typed?.y ?? 0)).toBeGreaterThan(8);
    await expectFingerSized({
      more: sheet.locator('button:visible, input:visible'),
    });
  });
}

test('a small crop of a photo with layers opens whole again under a finger', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 900, 600));
  await addLayer(page, 'layer:crop', {
    area: { x: 0.45, y: 0.45, width: 0.08, height: 0.1 },
  });
  await take(page);
  await expect(page.locator('[data-whole="drawn"]')).toBeVisible();
  for (const at of CORNERS) await expectFingerHit(handle(page, at));
  await drag(page, 0, [0.02, 0.02]);
  await expect.poll(async () => (await cropOf(page)).area.x).toBeLessThan(0.06);
});

test('dragged beside the frame by a finger the photo turns', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 900, 600));
  await take(page);
  // Room beside the frame to press.
  await drag(page, 4, [0.6, 0.6]);
  const frame = await page.locator('[data-crop-frame]').boundingBox();
  if (!frame) throw new Error('no frame');
  const [x, y] = [frame.x + frame.width / 2, frame.y + frame.height / 2];
  const far = frame.width / 2 + 50;
  const at = (degrees: number) => ({
    x: x + far * Math.cos((degrees * Math.PI) / 180),
    y: y + far * Math.sin((degrees * Math.PI) / 180),
  });
  const device = await page.context().newCDPSession(page);
  const touch = (type: string, touchPoints: { x: number; y: number }[]) =>
    device.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints,
    });
  await touch('touchStart', [at(0)]);
  for (const degrees of [3, 6, 9, 12]) await touch('touchMove', [at(degrees)]);
  await touch('touchEnd', []);
  await expect
    .poll(async () => {
      const { canvas = [] } = (await photoOf(page, null, 'layers')) as {
        canvas?: { toolId: string; values: { angle?: number } }[];
      };
      const turned = canvas.find(({ toolId }) => toolId === 'layer:transform');
      return Math.abs(Number(turned?.values.angle ?? 0) - 12);
    })
    .toBeLessThan(1);
});
