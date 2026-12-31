import { test } from '../fixtures';
import { expectHdrSwitchFits } from './hdr-export';

/* The Export sheet of an HDR photo on a tablet (E-09). */

for (const path of ['/', '/ko']) {
  test(`the HDR switch fits ${path}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: path === '/' ? 'light' : 'dark' });
    await expectHdrSwitchFits(page, path);
  });
}
