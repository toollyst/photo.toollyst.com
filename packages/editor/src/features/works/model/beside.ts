import type { KeywordEntry, PhotoInfo } from '@photo/doc';
import { create } from 'zustand';

import {
  loadKeywordList,
  loadWorks,
  readWorkBeside,
  useKeywordListStore,
  useWorksStore,
  type Work,
  worksKept,
  writeWorkBeside,
} from '../../../entities/work';
import { isRaw } from '../../../shared/lib/image';
import {
  type Beside,
  besideOf,
  besideWith,
} from '../../../shared/lib/xmp-beside';
import { settings, sidecars } from '../../../shared/platform';

/*
 * What is said of the library's photos (stars, labels, words, keywords, and
 * when and where they were taken), written in the `.xmp` beside each file
 * for other programs to read, as it changes: off until the person turns it
 * on (Lightroom's Automatically Write Changes Into XMP). Only what was said
 * here since it was last written goes in; the photos are never written.
 */

const SETTING = 'toollyst:beside';
/** How long what is said settles before it is written. */
const SETTLES_MS = 700;

export const useBesideStore = create<{
  on: boolean;
  /** How many are still to be written. */
  left: number;
  /** How many couldn't be: a disk that is out, a folder that can't be written in. */
  failed: number;
}>()(() => ({ on: false, left: 0, failed: 0 }));

/** Whether this device can write beside a photo. */
export const canWriteBeside = () => !!sidecars();

const isOn = () => {
  try {
    return settings().get(SETTING) === 'on';
  } catch {
    return false;
  }
};

/** What was last written beside each work's photo; read once. */
let last: Promise<Map<string, Beside>> | null = null;
const lastWritten = () => {
  last ??= readWorkBeside().then(
    ({ value }) => new Map(Object.entries(value as Record<string, Beside>)),
    () => new Map(),
  );
  return last;
};

/** What goes beside each, worked out once for what is said and the Keyword List as they are. */
const worked = new WeakMap<PhotoInfo, { list: unknown; text: string }>();
function textOf(info: PhotoInfo, list: readonly KeywordEntry[]): string {
  const known = worked.get(info);
  if (known?.list === list) return known.text;
  const text = JSON.stringify(besideOf(info, list));
  worked.set(info, { list, text });
  return text;
}
const NOTHING = JSON.stringify(besideOf(undefined));

/** Each file's work: of copies of one photo, the first made speaks for it. */
function photosOf(works: readonly Work[]): { ref: string; work: Work }[] {
  const by = new Map<string, Work>();
  for (const work of works) {
    const { source } = work;
    if (source.kind !== 'file' || !source.ref || source.project) continue;
    const other = by.get(source.ref);
    if (!other || work.createdAt < other.createdAt) by.set(source.ref, work);
  }
  return [...by].map(([ref, work]) => ({ ref, work }));
}

/** What couldn't be written, as it was: tried again once it changes, or the app starts anew. */
const failed = new Map<string, string>();

let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;

async function pass() {
  const beside = sidecars();
  const { works } = useWorksStore.getState();
  if (!beside || !works) return;
  const list = await loadKeywordList().catch(() => []);
  const before = await lastWritten();
  const due = photosOf(works).flatMap(({ ref, work }) => {
    const text = textOf(work.info, list);
    const was = before.get(work.id);
    return text === (was ? JSON.stringify(was) : NOTHING) ||
      failed.get(work.id) === text
      ? []
      : [{ ref, work, text, was: was ?? null }];
  });
  let left = due.length;
  const tell = () => useBesideStore.setState({ left, failed: failed.size });
  tell();
  let since = Date.now();
  const keep = async () => {
    since = Date.now();
    const here = new Set(useWorksStore.getState().works?.map(({ id }) => id));
    for (const id of before.keys()) if (!here.has(id)) before.delete(id);
    await writeWorkBeside(Object.fromEntries(before));
  };
  for (const { ref, work, text, was } of due) {
    if (!useBesideStore.getState().on) break;
    const name = isRaw({
      name: work.source.kind === 'file' ? work.source.name : work.name,
      type: work.source.kind === 'file' ? work.source.type : '',
    })
      ? 'instead'
      : 'after';
    const now = JSON.parse(text) as Beside;
    try {
      const there = await beside.read(ref, name);
      // Nothing to say, and none there to say it in: none is made.
      if (there !== null || text !== NOTHING) {
        const made = besideWith(there, now, was, new Date());
        // One there that isn't XMP as we know it is left alone.
        if (!made) throw new Error('The .xmp there can’t be read.');
        await beside.write(ref, name, made);
      }
      before.set(work.id, now);
      failed.delete(work.id);
    } catch {
      failed.set(work.id, text);
    }
    left--;
    if (Date.now() - since > 2000) {
      await keep();
      tell();
    }
  }
  if (due.length) await keep();
  tell();
}

/** Writes what is due, once what is said settles. */
function soon() {
  if (!useBesideStore.getState().on) return;
  if (running) {
    again = true;
    return;
  }
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    again = false;
    running = pass()
      .catch(() => {})
      .finally(() => {
        running = null;
        if (again) soon();
      });
  }, SETTLES_MS);
}

/** Turns it on, which writes what was said already too, or off. */
export function writeBeside(on: boolean) {
  if (on) settings().set(SETTING, 'on');
  else settings().remove(SETTING);
  failed.clear();
  useBesideStore.setState({ on, left: 0, failed: 0 });
  if (on) void loadWorks().then(soon, () => {});
}

/** Writes what is said beside the photos for as long as the app is open and it is on. Returns the stop. */
export function startBeside(): () => void {
  if (!sidecars()) return () => {};
  const stops = [
    useWorksStore.subscribe(soon),
    useKeywordListStore.subscribe(soon),
  ];
  if (isOn() && worksKept()) {
    useBesideStore.setState({ on: true });
    void loadWorks().then(soon, () => {});
  }
  return () => {
    for (const stop of stops) stop();
    if (timer) clearTimeout(timer);
  };
}
