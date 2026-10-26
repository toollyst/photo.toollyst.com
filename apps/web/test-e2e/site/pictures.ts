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

/** The home story's stage: the picture over its stacked planes. */
const storyStage = (page: Page) => page.locator('[data-stack] > div').first();

/** The story's plane on screen, and whether it is drawn. */
export const storyPicture = (page: Page) =>
  storyStage(page).evaluate((stage) =>
    [...stage.querySelectorAll('img')]
      .filter((img) => img.classList.contains('opacity-100'))
      .map((img) => ({
        file: new URL(img.src).pathname.split('/').pop() ?? '',
        drawn: img.complete && img.naturalWidth > 0,
      })),
  );

type Frames = { frames: number; blank: number };

/**
 * Watches the story's stage every frame from now on; the reader says how
 * many frames there were, and in how many no drawn plane was on screen.
 */
export async function watchStoryFrames(page: Page) {
  await storyStage(page).evaluate((stage) => {
    const seen: Frames = { frames: 0, blank: 0 };
    (window as unknown as { __storyFrames: Frames }).__storyFrames = seen;
    const look = () => {
      seen.frames++;
      const drawn = [...stage.querySelectorAll('img')].some(
        (img) =>
          img.classList.contains('opacity-100') &&
          img.complete &&
          img.naturalWidth > 0,
      );
      if (!drawn) seen.blank++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { __storyFrames: Frames }).__storyFrames,
    );
}
