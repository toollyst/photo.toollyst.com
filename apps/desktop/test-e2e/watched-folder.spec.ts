import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { ElectronApplication, Page } from '@playwright/test';

import {
  answerDialogs,
  expect,
  quit,
  solidPhoto,
  tempFolder,
  test,
} from './fixtures';

/*
 * Folders on this computer watched for photos that come there, and what is
 * said of photos written beside them (docs/build/items/N-27.md).
 */

const side = (page: Page) =>
  page.getByRole('navigation', { name: 'What the photos are in' });
const photo = (page: Page, name: string) =>
  page
    .getByRole('list', { name: 'Recent' })
    .getByRole('button', { name: new RegExp(`^${name}`) });

const picture = (name: string, color: [number, number, number]) =>
  solidPhoto(name, 900, 600, color).buffer;

/** Watches a folder on the disk, from Home with nothing in it yet. */
async function watch(
  { app, page }: { app: ElectronApplication; page: Page },
  inbox: string,
) {
  await answerDialogs(app, { open: [inbox], save: null });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Watch a folder…' }).click();
  await page
    .getByRole('dialog', { name: 'Watch inbox' })
    .getByRole('button', { name: 'Watch', exact: true })
    .click();
}

test('a photo copied into a watched folder comes in once it is whole, and while the app or the disk was away', async ({
  launch,
}) => {
  const root = tempFolder('photo-watched-');
  const inbox = join(root, 'inbox');
  mkdirSync(join(inbox, 'day 1'), { recursive: true });
  writeFileSync(join(inbox, 'there.png'), picture('there.png', [200, 60, 60]));

  const first = await launch();
  const { page } = first;
  await watch(first, inbox);
  await expect(photo(page, 'there.png')).toBeVisible();
  await photo(page, 'there.png').focus();
  await page.keyboard.press('b');

  // Copied a part at a time: not before it is all there, and soon after.
  const slow = picture('slow.png', [60, 200, 60]);
  const path = join(inbox, 'day 1', 'slow.png');
  const parts = 6;
  for (let i = 0; i < parts; i++) {
    appendFileSync(
      path,
      slow.subarray(
        Math.floor((slow.length * i) / parts),
        Math.floor((slow.length * (i + 1)) / parts),
      ),
    );
    if (i < parts - 1) await page.waitForTimeout(250);
  }
  const whole = Date.now();
  await expect(photo(page, 'slow.png')).toBeVisible();
  expect(Date.now() - whole).toBeLessThan(3500);

  // The disk is taken out, a photo put on it elsewhere, and it is back.
  const away = join(root, 'away');
  renameSync(inbox, away);
  await expect(
    side(page).getByRole('button', { name: /inbox\s*!/ }),
  ).toBeVisible({ timeout: 25_000 });
  writeFileSync(join(away, 'away.png'), picture('away.png', [60, 60, 200]));
  renameSync(away, inbox);
  await expect(photo(page, 'away.png')).toBeVisible({ timeout: 25_000 });
  await quit(first.app);

  writeFileSync(join(inbox, 'night.png'), picture('night.png', [20, 20, 40]));
  const again = await launch();
  await expect(photo(again.page, 'night.png')).toBeVisible();
  await expect(again.page.locator('[data-photo]')).toHaveCount(4);
});

const THEIRS = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
   crs:Exposure2012="+0.35"/>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

test('stars and labels go beside the photos once it is turned on, with what others wrote left there', async ({
  launch,
}) => {
  const root = tempFolder('photo-beside-');
  const inbox = join(root, 'inbox');
  mkdirSync(inbox);
  for (const name of ['one.png', 'two.png']) {
    writeFileSync(join(inbox, name), picture(name, [90, 120, 160]));
  }
  writeFileSync(join(inbox, 'two.png.xmp'), THEIRS);
  const first = await launch();
  const { page } = first;
  await watch(first, inbox);
  await expect(photo(page, 'two.png')).toBeVisible();
  const before = readFileSync(join(inbox, 'two.png'));

  await photo(page, 'one.png').focus();
  await page.keyboard.press('4');
  await expect(photo(page, 'one.png')).toHaveAccessibleName(/4 stars/);
  await page.waitForTimeout(1200);
  // Off until it is asked for.
  expect(existsSync(join(inbox, 'one.png.xmp'))).toBe(false);

  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('tab', { name: /^Your work/ }).click();
  await settings
    .getByRole('switch', { name: 'Write .xmp files beside my photos' })
    .click();
  await expect
    .poll(() =>
      existsSync(join(inbox, 'one.png.xmp'))
        ? readFileSync(join(inbox, 'one.png.xmp'), 'utf8')
        : '',
    )
    .toContain('<xmp:Rating>4</xmp:Rating>');
  await page.keyboard.press('Escape');

  await photo(page, 'two.png').focus();
  await page.keyboard.press('6');
  const two = () => readFileSync(join(inbox, 'two.png.xmp'), 'utf8');
  await expect.poll(two).toContain('<xmp:Label>Red</xmp:Label>');
  expect(two()).toContain('crs:Exposure2012="+0.35"');
  // Taken back, it goes from there too.
  await page.keyboard.press('6');
  await expect.poll(two).not.toContain('xmp:Label');
  expect(two()).toContain('crs:Exposure2012="+0.35"');
  expect(readFileSync(join(inbox, 'two.png')).equals(before)).toBe(true);
});
