import { photo, test } from '../fixtures';
import { launch, photos, standInLaunchQueue } from './agent';

// engine/photos.spec.ts:61's start in a browser just opened: how long each
// part of it takes. The second time in the same browser is the warm one.
for (const n of [1, 2]) {
  test(`the first photos, time ${n}`, async ({ page }) => {
    await standInLaunchQueue(page);
    const from = Date.now();
    const said: string[] = [];
    const say = (what: string) => said.push(`${what} ${Date.now() - from}`);
    page.on('worker', (worker) => say(`worker ${worker.url().slice(-24)}`));
    await page.goto('/');
    say('page');
    await launch(page, [
      photo('first.png', 80, 60),
      photo('second.png', 80, 60),
    ]);
    say('handed over');
    let seen = -1;
    while (seen < 2 && Date.now() - from < 25_000) {
      const count = (await photos(page)).length;
      if (count !== seen) say(`${count} open`);
      seen = count;
      await page.waitForTimeout(20);
    }
    console.log(`COLD ${n}: ${said.join(', ')}`);
  });
}
