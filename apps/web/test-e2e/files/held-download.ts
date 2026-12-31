import type { Locator, Page } from '@playwright/test';

import { expect } from '../fixtures';

/*
 * A model download held mid-way: the window's requests for model files get
 * a body that only grows when the test sends bytes, and never ends until it
 * is cancelled. Nothing goes to the network.
 */

type Held = Window & {
  __sendModelBytes?: (bytes: number) => void;
  /** How many downloads are held. */
  __heldDownloads?: () => number;
};

export async function holdModelDownloads(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    const bodies: ReadableStreamDefaultController<Uint8Array>[] = [];
    (window as Held).__sendModelBytes = (bytes) => {
      for (const body of bodies) body.enqueue(new Uint8Array(bytes));
    };
    (window as Held).__heldDownloads = () => bodies.length;
    window.fetch = (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (!url.startsWith('https://huggingface.co/')) return real(input, init);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          bodies.push(controller);
          init?.signal?.addEventListener('abort', () =>
            controller.error(init.signal?.reason),
          );
        },
      });
      return Promise.resolve(new Response(body));
    };
  });
  return {
    /** Lets `bytes` more of each held download come, once one has been asked for. */
    send: async (bytes: number) => {
      await page.waitForFunction(() => (window as Held).__heldDownloads?.());
      await page.evaluate((n) => (window as Held).__sendModelBytes?.(n), bytes);
    },
  };
}

/**
 * The download's column at a row's end (the bar and its count) and the
 * Cancel beside it: the count stays inside the column, the column keeps
 * clear of Cancel, and its width holds while the count grows.
 */
export async function expectCountFits(
  row: Locator,
  progress: Locator,
  cancel: Locator,
  grow: () => Promise<void>,
  counted: RegExp,
) {
  const column = progress.locator('..');
  const before = await column.boundingBox();
  await grow();
  await expect(row).toContainText(counted);
  const after = await column.boundingBox();
  const button = await cancel.boundingBox();
  if (!before || !after || !button) throw new Error('Not on screen.');
  expect(after.width).toBeCloseTo(before.width, 0);
  expect(after.x + after.width).toBeLessThanOrEqual(button.x);
}
