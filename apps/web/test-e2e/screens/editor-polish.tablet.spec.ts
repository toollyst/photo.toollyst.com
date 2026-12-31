import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  test,
  ui,
} from '../fixtures';
import {
  expectFingerHit,
  expectFingerSized,
  homeWithRecent,
  LONG_HANGUL,
  nameReach,
} from '../polish';

/*
 * The studio on a tablet held upright, held to the UI rules where a review
 * found them broken (RT-64, RT-81, RT-84, RT-85): targets a finger hits,
 * what a mouse would hover shown, names never cut.
 */

test('RT-64, RT-81: every button on the top bar, the dock and Home is 44 px for a finger', async ({
  page,
}) => {
  await page.goto('/');
  const { home } = ui(page);
  await expectFingerSized({
    'Home › Send feedback': home.getByRole('button', { name: 'Send feedback' }),
    'Home › Settings': home.getByRole('button', { name: 'Settings' }),
  });
  await openWithPicker(page, [photo('photo.png', 640, 800)]);
  const { topBar, dock } = ui(page);
  await expectFingerSized({
    'top bar › Home': topBar.getByRole('button', { name: 'Toollyst Photo' }),
    'top bar › Export': topBar.getByRole('button', { name: 'Export' }),
    'top bar › Send feedback': topBar.getByRole('button', {
      name: 'Send feedback',
    }),
    'top bar › Settings': topBar.getByRole('button', { name: 'Settings' }),
    dock: dock.getByRole('button'),
  });
});

test('RT-84: a Recent card shows its name and when without a hover', async ({
  page,
}) => {
  const card = await homeWithRecent(page, 'kept.png');
  const caption = card.locator(':scope > span[aria-hidden]', {
    hasText: 'kept.png',
  });
  await expect(caption).toHaveCSS('opacity', '1');
});

test('RT-85: a long Hangul name is whole on the top bar, beside its buttons', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo(LONG_HANGUL, 640, 800)]);
  const { topBar } = ui(page);
  const title = topBar.getByRole('heading', { level: 1 });
  await expect(title).toHaveText(LONG_HANGUL);
  const name = await title.boundingBox();
  const exportBox = await topBar
    .getByRole('button', { name: 'Export' })
    .boundingBox();
  if (!name || !exportBox) throw new Error('not laid out');
  expect(name.x + name.width).toBeLessThanOrEqual(exportBox.x);
  // Whole, or behind a scrollbar that says there is more.
  expect(await nameReach(title)).toBeNull();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'a long Hangul name on a tablet');
});

test('RT-118: a HelpTip’s ? takes a finger 44 px around, drawn at its own size', async ({
  page,
}) => {
  await page.goto('/');
  await ui(page).home.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('tab', { name: /^Keys/ }).click();
  const tip = settings.getByRole('button', { name: 'How to change a key' });
  await expect(tip).toBeVisible();
  // The icon keeps its 20 px, so nothing beside it moves; a finger gets 44.
  const box = await tip.boundingBox();
  expect(box && Math.round(box.width)).toBe(20);
  await expectFingerHit(tip);
  await tip.click();
  await expect(page.getByText(/^Click a key to change it/)).toBeVisible();
});
