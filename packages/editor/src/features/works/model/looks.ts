import { closeness, closest, LOOK_NUMBERS } from '@photo/engine';

import {
  keepLooks,
  type Look,
  loadLooks,
  loadWorks,
  readWorkThumb,
} from '../../../entities/work';
import { eachOf } from '../../../shared/lib/each-of';
import { inSlices } from '../../../shared/lib/in-slices';
import {
  LOOKS_ITEM,
  lookAt,
  modelFor,
  modelHere,
  readWords,
} from '../../../shared/models';

/*
 * Lightroom's Visual Search over the library: photos found by what they
 * show, said in words. Each is looked at once, on this device, by its
 * small picture, as it is with its edits; an edited one is looked at again.
 */

/** Photos looked at together: what a GPU does at once. */
const TOGETHER = 16;
/** What was seen is kept this often, ms. */
const KEEP_MS = 3000;

/** The model photos are looked at with here, by id. */
const modelNow = async () =>
  (await modelFor(LOOKS_ITEM, undefined, 'none')).model.id;

/** Whether its model is on this device. */
export const canFindByLook = async () => !!(await modelHere(LOOKS_ITEM));

/** The photos not looked at yet, or changed since, the newest first. */
async function unseen() {
  const works = await loadWorks();
  const { places, placeOf } = await loadLooks(await modelNow());
  const here = new Set(works.map(({ id }) => id));
  return {
    gone: [...placeOf.keys()].filter((id) => !here.has(id)),
    wanted: works.filter(({ id, updatedAt, picture }) => {
      const place = placeOf.get(id);
      const at = place === undefined ? undefined : places[place]?.at;
      return picture !== null && at !== updatedAt;
    }),
  };
}

/** How many there are still to look at. */
export const photosUnseen = async () => (await unseen()).wanted.length;

/**
 * Looks at the photos not looked at yet. `onLooked` hears how many are
 * done; `signal` ends it, and the next time goes on from there. Those that
 * have no picture to look at now are passed by.
 */
export async function lookAtPhotos({
  onLooked,
  signal,
}: {
  onLooked?: (done: number, total: number) => void;
  signal?: AbortSignal;
} = {}): Promise<{ looked: number; failed: number }> {
  const model = await modelNow();
  const { wanted, gone } = await unseen();
  if (gone.length) await keepLooks(model, [], gone);
  let seen: Look[] = [];
  let looked = 0;
  let failed = 0;
  let keptAt = performance.now();
  const keep = async () => {
    const now = seen;
    seen = [];
    keptAt = performance.now();
    if (now.length) await keepLooks(model, now);
  };
  const groups: (typeof wanted)[] = [];
  for (let i = 0; i < wanted.length; i += TOGETHER) {
    groups.push(wanted.slice(i, i + TOGETHER));
  }
  // The next are read while the model is at some.
  await eachOf(groups, 2, async (group) => {
    if (signal?.aborted) return;
    const read = await Promise.all(
      group.map(async (work) => {
        const thumb = await readWorkThumb(work.id).catch(() => null);
        const picture =
          thumb && (await createImageBitmap(thumb).catch(() => null));
        return picture ? { work, picture } : null;
      }),
    );
    const there = read.filter((each) => each !== null);
    failed += group.length - there.length;
    if (signal?.aborted || !there.length) {
      for (const { picture } of there) picture.close();
      return;
    }
    const numbers = await lookAt(there.map(({ picture }) => picture));
    there.forEach(({ work }, n) => {
      const from = n * LOOK_NUMBERS;
      seen.push({
        id: work.id,
        at: work.updatedAt,
        numbers: numbers.slice(from, from + LOOK_NUMBERS),
      });
    });
    looked += there.length;
    onLooked?.(looked + failed, wanted.length);
    if (performance.now() - keptAt > KEEP_MS) await keep();
  });
  await keep();
  return { looked, failed };
}

/** Photos compared with the words before the hand may have its turn. */
const AT_ONCE = 1000;

function* compare(
  words: Float32Array,
  numbers: Int8Array,
  sizes: Float32Array,
  close: Float32Array,
): Generator<void, void> {
  for (let from = 0; from < close.length; from += AT_ONCE) {
    const to = Math.min(from + AT_ONCE, close.length);
    closeness(words, numbers, sizes, close, from, to);
    yield;
  }
}

/** What was asked last, as numbers: typing on asks the same again. */
const said = new Map<string, Promise<Float32Array>>();
const SAID_MOST = 100;

/** The photos that show what the words say, by id, the closest first. */
export async function photosShowing(
  words: string,
  most = 200,
): Promise<string[]> {
  const asked = words.trim().toLowerCase();
  if (!asked) return [];
  let numbers = said.get(asked);
  if (!numbers) {
    numbers = readWords(asked);
    said.set(asked, numbers);
    numbers.catch(() => said.delete(asked));
    for (const old of said.keys()) {
      if (said.size <= SAID_MOST) break;
      said.delete(old);
    }
  }
  const [now, looks] = await Promise.all([numbers, modelNow().then(loadLooks)]);
  const close = new Float32Array(looks.places.length);
  await inSlices(compare(now, looks.numbers, looks.sizes, close));
  return closest(close, most).flatMap((at) => looks.places[at]?.id ?? []);
}
