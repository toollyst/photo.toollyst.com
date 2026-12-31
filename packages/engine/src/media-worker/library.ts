import type * as Mediabunny from 'mediabunny';

import { importCode, workerCode } from '../core/import-code';

/*
 * Media worker only. What takes video and sound files apart (mediabunny,
 * MPL-2.0), from the public CDN at a pinned version; the platform's own
 * WebCodecs decode what is in them. ProRes and AC-3, which few browsers
 * decode, have a decoder each beside it, asked for with a file that needs it.
 */

const MEDIA_URL =
  'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs';

type Library = typeof Mediabunny;

let library: Promise<Library> | undefined;

export function mediaLibrary(): Promise<Library> {
  library ??= importCode<Library>(MEDIA_URL).catch((error) => {
    library = undefined;
    throw error;
  });
  return library;
}

/** A decoder of its own for a codec: a script that finds the library as a global, taken only as the very file named. */
type Extra = {
  url: string;
  hash: string;
  /** What the script calls itself, and what starts it. */
  name: string;
  start: string;
};

const PRORES: Extra = {
  url: 'https://cdn.jsdelivr.net/npm/@mediabunny/prores@1.66.8/dist/bundles/mediabunny-prores.min.js',
  hash: 'f91d6b0356895d3b7c3b61d2636025d0daf64bb51dfa259f8540b158bb5a5cfb',
  name: 'MediabunnyProres',
  start: 'registerProresDecoder',
};
const AC3: Extra = {
  url: 'https://cdn.jsdelivr.net/npm/@mediabunny/ac3@1.66.8/dist/bundles/mediabunny-ac3.min.js',
  hash: 'cf82ae7947a07602f93719a4f8d7efd0bd6542484dd43702917c52f7e855c93c',
  name: 'MediabunnyAc3',
  start: 'registerAc3Decoder',
};
const EXTRAS = new Map([
  ['prores', PRORES],
  ['ac3', AC3],
  ['eac3', AC3],
]);

const started = new Map<Extra, Promise<void>>();

async function startExtra({ url, hash, name, start }: Extra) {
  Object.assign(self, { Mediabunny: await mediaLibrary() });
  const address = await workerCode(url, hash, `\nexport { ${name} };`);
  try {
    const module = await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ address
    );
    module[name][start]();
  } finally {
    URL.revokeObjectURL(address);
  }
}

/** Gets the decoder a codec has beside the library; false when it has none. */
export async function addDecoder(codec: string): Promise<boolean> {
  const extra = EXTRAS.get(codec);
  if (!extra) return false;
  let starting = started.get(extra);
  if (!starting) {
    starting = startExtra(extra);
    started.set(extra, starting);
    starting.catch(() => started.delete(extra));
  }
  await starting;
  return true;
}
