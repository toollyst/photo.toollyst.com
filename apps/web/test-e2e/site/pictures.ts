import { makePng } from '@photo/test-assets';
import type { Page } from '@playwright/test';

/**
 * One sample's pictures on our CDN (`photo/replays/<id>/NN.webp`), held
 * until let go, as if they were slow to come; a small picture stands in for
 * each. Over the `assets` fixture's stand-in, for this page only.
 */
export async function holdPictures(page: Page, sample: string) {
  /** The files asked for, in order ("08.webp"). */
  const asked: string[] = [];
  const waiting = new Map<string, (() => void)[]>();
  let held = (_file: string) => true;
  const release = () => {
    for (const [file, goes] of waiting)
      if (!held(file)) {
        for (const go of goes) go();
        waiting.delete(file);
      }
  };
  const picture = makePng(48, 60);
  await page.route(
    `https://cdn.jsdelivr.net/gh/toollyst/assets@*/photo/replays/${sample}/*`,
    async (route) => {
      const file = new URL(route.request().url()).pathname.split('/').pop();
      if (!file) return route.abort();
      asked.push(file);
      if (held(file))
        await new Promise<void>((go) =>
          waiting.set(file, [...(waiting.get(file) ?? []), go]),
        );
      await route.fulfill({ contentType: 'image/png', body: picture });
    },
  );
  return {
    asked,
    /** Lets every picture come, now and later, but those in `but`. */
    letGo(...but: string[]) {
      held = (file) => but.includes(file);
      release();
    },
  };
}

/** The home's cover: the picture over its stacked planes. */
const storyStage = (page: Page) => page.locator('[data-stack]').first();

/** The cover's plane on screen, and whether it is drawn. */
export const storyPicture = (page: Page) =>
  storyStage(page).evaluate((stage) =>
    [...stage.querySelectorAll('img')]
      .filter((img) => img.classList.contains('opacity-100'))
      .map((img) => ({
        file: new URL(img.src).pathname.split('/').pop() ?? '',
        drawn: img.complete && img.naturalWidth > 0,
      })),
  );
