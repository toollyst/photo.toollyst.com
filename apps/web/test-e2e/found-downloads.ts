import { itemModels } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

/*
 * Downloading the models that find things, stood in for from the first
 * byte to the last: files of zeros the catalog's size, the model's name at
 * their start (as `keptItem` leaves them), which come as far as the test
 * says. What is asked is the check of their bytes: their SHA-256, worked
 * out all the same, is told to the page as the pinned one. Nothing goes to
 * the network, and the app is as it ships.
 */

type File = { url: string; bytes: number; sha256: string; model: string };

type Host = Window & {
  __downloads: {
    asked: string[];
    /** Lets each file asked for, now and later, come this far (0–1); 1 ends it. */
    come(share: number): void;
    /** The network is gone, or back. */
    gone: boolean;
    /** The device keeps no file any more, or does again. */
    full: boolean;
  };
};

const filesOf = (item: string): File[] =>
  itemModels(item).flatMap((model) =>
    model.files.map(({ url, bytes, sha256 }, index) => ({
      url,
      bytes,
      sha256,
      model: model.files.length > 1 ? `${model.id}#${index}` : model.id,
    })),
  );

/** Call before the page opens. */
export async function standInDownloads(
  page: Page,
  items: readonly string[] = [
    'cutout',
    'sky',
    'depth',
    'objects',
    'people',
    'faces',
  ],
) {
  await page.addInitScript((files) => {
    const PIECE = 8 * 1024 * 1024;
    type Body = {
      file: (typeof files)[number];
      sent: number;
      over: boolean;
      controller: ReadableStreamDefaultController<Uint8Array>;
    };
    const bodies: Body[] = [];
    let share = 0;
    const push = (body: Body) => {
      const until = Math.floor(body.file.bytes * share);
      while (!body.over && body.sent < until) {
        const piece = new Uint8Array(Math.min(PIECE, until - body.sent));
        if (!body.sent) {
          const name = new TextEncoder().encode(body.file.model);
          if (piece.length < name.length) return;
          piece.set(name);
        }
        body.sent += piece.length;
        body.controller.enqueue(piece);
      }
      if (body.over || body.sent < body.file.bytes) return;
      body.over = true;
      body.controller.close();
    };
    const downloads: Host['__downloads'] = {
      asked: [],
      come: (now) => {
        share = now;
        for (const body of bodies) push(body);
      },
      gone: false,
      full: false,
    };
    (window as unknown as Host).__downloads = downloads;

    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      const file = files.find((each) => each.url === url);
      if (!file) return real(input, init);
      downloads.asked.push(url);
      if (downloads.gone) return Promise.reject(new TypeError('no network'));
      return Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              const body = { file, sent: 0, over: false, controller };
              bodies.push(body);
              init?.signal?.addEventListener('abort', () => {
                if (!body.over) controller.error(init.signal?.reason);
                body.over = true;
              });
              push(body);
            },
          }),
        ),
      );
    };

    // Before the app hears of it: the bytes are zeros, so the hash can't be the pinned one.
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener('message', ({ data }) => {
          const { joined } = (data ?? {}) as {
            joined?: { file: Blob; sha256: string };
          };
          const pinned = files.find(({ bytes }) => bytes === joined?.file.size);
          if (joined && pinned) joined.sha256 = pinned.sha256;
        });
      }
    };

    const write = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = function (options) {
      return downloads.full
        ? Promise.reject(new DOMException('no room', 'QuotaExceededError'))
        : write.call(this, options);
    };
  }, items.flatMap(filesOf));

  return {
    /** How many files were asked of the network so far. */
    asked: () =>
      page.evaluate(() => (window as unknown as Host).__downloads.asked.length),
    come: (share: number) =>
      page.evaluate(
        (to) => (window as unknown as Host).__downloads.come(to),
        share,
      ),
    set: (how: { gone?: boolean; full?: boolean }) =>
      page.evaluate(
        (how) =>
          void Object.assign((window as unknown as Host).__downloads, how),
        how,
      ),
  };
}
