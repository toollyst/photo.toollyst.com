import { rawStep } from '@photo/doc';
import { rawGain } from '@photo/engine';
import { create } from 'zustand';

import { msg, translate } from '../../../shared/i18n';
import { isRaw } from '../../../shared/lib/image';
import { RawFileGone, rawCameraData } from '../../../shared/lib/raw';
import { addAsset, assetBlob, forgetAssets, setAssetOrigin } from './assets';
import { photoOrigin } from './origins';
import { photoAssets, usePhotoStore } from './store';

/*
 * The camera data of the RAW files photos were opened from: an asset of
 * their linear pixels, which Camera RAW develops (145 MB for 24 MP). Read
 * in turn, one file at a time, since a decode under way can't be stopped:
 * ahead for the photo a person looks at, once nothing is calculated, and
 * at once for what waits for it (a value set, Auto, the dropper, an
 * agent). A file is read once. What is left of a photo nobody touched goes
 * once three others were looked at since; what a photo's steps or its
 * history draw is the store's (`photoAssets`).
 */

/** How a RAW file's camera data stands; nothing while nobody asked. */
export type CameraData =
  | { state: 'waiting' | 'reading' }
  | { state: 'ready'; linear: string }
  /** Not read: the file can't be found again, or the decoder didn't do it. */
  | { state: 'failed'; why: 'file' | 'decoder' };

/** A RAW's camera data asked for and not read: `why`, and what a person is told. */
export class CameraDataNotRead extends Error {
  constructor(
    readonly why: 'file' | 'decoder',
    cause: unknown,
  ) {
    super(NOT_READ[why], { cause });
  }
  get said(): string {
    return translate(this.message);
  }
}
const NOT_READ = {
  file: msg(
    'The RAW file isn’t where it was, so its camera data can’t be read.',
  ),
  decoder: msg(
    'The camera data couldn’t be read. Check your connection, then try again.',
  ),
};

/** As many as are kept for photos looked at and left as they were. */
const KEPT = 3;

const useReads = create<{ reads: ReadonlyMap<File, CameraData> }>(() => ({
  reads: new Map(),
}));

type Job = {
  file: File;
  /** Something waits for it: read whatever the person looks at. */
  asked: boolean;
  done: Promise<string>;
  resolve: (linear: string) => void;
  reject: (error: unknown) => void;
};
/** The files to read, in turn, and the one being read. */
const jobs: Job[] = [];
let current: Job | null = null;
/** Files looked at, the last one last. */
const seen: File[] = [];
/** Files whose data something asked for: kept, until who asked is done with it (`withCameraData`) or their photos close. */
const asked = new Set<File>();
/** How many of those are at work with a file. */
const working = new Map<File, number>();
/** The automatic gain of camera data read, by asset. */
const gains = new Map<string, Promise<number>>();

const readOf = (file: File) => useReads.getState().reads.get(file);

function setRead(file: File, read: CameraData | null) {
  const reads = new Map(useReads.getState().reads);
  if (read) reads.set(file, read);
  else reads.delete(file);
  useReads.setState({ reads });
}

/** The RAW file a photo was opened from; null for any other. */
function rawFileOf(photoId: string): File | null {
  const origin = photoOrigin(photoId);
  return origin?.kind === 'file' && isRaw(origin.file) ? origin.file : null;
}

/** The camera data the photo's own Camera RAW draws, when it is here. */
function ownLinear(photoId: string): string | null {
  const photo = usePhotoStore.getState().photos[photoId];
  const linear = photo && rawStep(photo)?.values.linear;
  return typeof linear === 'string' && assetBlob(linear) ? linear : null;
}

/** Whether a photo is developed from camera data: opened from a RAW file, or with Camera RAW already. */
export const isRawPhoto = (photoId: string): boolean => {
  const photo = usePhotoStore.getState().photos[photoId];
  return !!rawFileOf(photoId) || (!!photo && !!rawStep(photo));
};

/** Whether any open photo came from `file`. */
const isOpen = (file: File) =>
  usePhotoStore.getState().order.some((id) => rawFileOf(id) === file);

/** Whether a photo of `file` draws `linear`, now or once undone. */
const isUsed = (file: File, linear: string) => {
  const state = usePhotoStore.getState();
  return state.order.some(
    (id) => rawFileOf(id) === file && photoAssets(state, id).has(linear),
  );
};

function forget(file: File, linear: string) {
  gains.delete(linear);
  forgetAssets([linear]);
  setRead(file, null);
}

/** Lets go of what was read for photos left as they were, but the last looked at. */
function letGo() {
  const idle = [...useReads.getState().reads]
    .flatMap(([file, read]) =>
      read.state === 'ready' &&
      !working.has(file) &&
      !asked.has(file) &&
      !isUsed(file, read.linear)
        ? [{ file, linear: read.linear }]
        : [],
    )
    .sort((a, b) => seen.indexOf(b.file) - seen.indexOf(a.file));
  for (const { file, linear } of idle.slice(KEPT)) forget(file, linear);
}

const calculating = () =>
  Object.values(usePhotoStore.getState().computing).some(Boolean);

/** Reads the next file: one something waits for, else one looked at once nothing is calculated. */
async function readNext() {
  if (current) return;
  const job =
    jobs.find((each) => each.asked) ?? (calculating() ? undefined : jobs[0]);
  if (!job) return;
  jobs.splice(jobs.indexOf(job), 1);
  current = job;
  const { file } = job;
  setRead(file, { state: 'reading' });
  try {
    const linear = addAsset(await rawCameraData(file));
    setAssetOrigin(linear, { file, part: { kind: 'raw' } });
    setRead(file, { state: 'ready', linear });
    job.resolve(linear);
    // Its photos closed meanwhile, and nothing waits for it.
    if (!job.asked && !isOpen(file)) forget(file, linear);
  } catch (error) {
    const why = error instanceof RawFileGone ? 'file' : 'decoder';
    setRead(file, { state: 'failed', why });
    job.reject(new CameraDataNotRead(why, error));
  } finally {
    current = null;
    letGo();
    void readNext();
  }
}

/** Starts what waits for the calculations to end; watched only while something does. */
let watching: (() => void) | null = null;
function watch() {
  if (watching) return;
  watching = usePhotoStore.subscribe((state, before) => {
    if (state.computing === before.computing) return;
    void readNext();
    if (jobs.length) return;
    watching?.();
    watching = null;
  });
}

/** Has a file read; `now`: something waits for it. */
function ask(file: File, now: boolean): Promise<string> {
  const known =
    current?.file === file ? current : jobs.find((job) => job.file === file);
  if (known) {
    known.asked ||= now;
    void readNext();
    return known.done;
  }
  let resolve: Job['resolve'] = () => {};
  let reject: Job['reject'] = () => {};
  const done = new Promise<string>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  // What only looks hears of it by its state.
  done.catch(() => {});
  jobs.push({ file, asked: now, done, resolve, reject });
  setRead(file, { state: 'waiting' });
  watch();
  void readNext();
  return done;
}

/**
 * The person looks at a photo: its RAW's camera data is read ahead, unless
 * they are gone before it starts (the function given back). One that
 * failed waits to be asked again.
 */
export function lookAtCameraData(photoId: string): () => void {
  const file = rawFileOf(photoId);
  if (!file) return () => {};
  const at = seen.indexOf(file);
  if (at >= 0) seen.splice(at, 1);
  seen.push(file);
  if (!readOf(file) && !ownLinear(photoId)) void ask(file, false);
  letGo();
  return () => {
    const job = jobs.find((each) => each.file === file);
    if (!job || job.asked) return;
    jobs.splice(jobs.indexOf(job), 1);
    setRead(file, null);
  };
}

/** Reads a RAW's camera data again after it failed. */
export function readCameraDataAgain(photoId: string) {
  const file = rawFileOf(photoId);
  if (file && readOf(file)?.state === 'failed') void ask(file, true);
}

/**
 * The camera data of a photo opened from a RAW file, read now when it
 * isn't here: its asset, kept here (never the caller's to forget) while
 * `work` with it goes on. Null for any other photo. Throws when the file
 * can't be read (`CameraDataNotRead`).
 */
export async function cameraData(photoId: string): Promise<string | null> {
  const own = ownLinear(photoId);
  if (own) return own;
  const file = rawFileOf(photoId);
  if (!file) return null;
  asked.add(file);
  const read = readOf(file);
  return read?.state === 'ready' ? read.linear : ask(file, true);
}

/**
 * Does work that asks for a photo's camera data and then edits it (Auto,
 * the dropper): what was read stays until it is done, however many other
 * photos are looked at meanwhile.
 */
export async function withCameraData<T>(
  photoId: string,
  work: () => Promise<T>,
): Promise<T> {
  const file = rawFileOf(photoId);
  if (!file) return work();
  working.set(file, (working.get(file) ?? 0) + 1);
  try {
    return await work();
  } finally {
    const left = (working.get(file) ?? 1) - 1;
    if (left) {
      working.set(file, left);
    } else {
      working.delete(file);
      asked.delete(file);
      letGo();
    }
  }
}

/** The photo's camera data as it stands, for a screen; null when it isn't a RAW, or nobody asked. */
export function useCameraData(photoId: string): CameraData | null {
  const file = rawFileOf(photoId);
  const read = useReads(({ reads }) => (file ? reads.get(file) : undefined));
  const linear = usePhotoStore(() => ownLinear(photoId));
  return read ?? (linear ? { state: 'ready', linear } : null);
}

/** A photo closes: its camera data goes when no other photo is of that file. */
export function forgetCameraData(photoId: string) {
  const file = rawFileOf(photoId);
  if (!file) return;
  const { order } = usePhotoStore.getState();
  if (order.some((id) => id !== photoId && rawFileOf(id) === file)) return;
  asked.delete(file);
  const at = seen.indexOf(file);
  if (at >= 0) seen.splice(at, 1);
  const waiting = jobs.findIndex((job) => job.file === file && !job.asked);
  if (waiting >= 0) jobs.splice(waiting, 1);
  const read = readOf(file);
  if (read?.state === 'ready') forget(file, read.linear);
  else if (read?.state === 'failed' || waiting >= 0) setRead(file, null);
}

/** Places of a file read to count its gain, and pixels in each. */
const SAMPLES = 512;
const RUN = 2048;
/** A RAW's linear pixels as a file: 12 bytes, then 6 a pixel (`packRawPixels`). */
const [HEAD, PIXEL] = [12, 6];

/**
 * The automatic gain (`rawGain`) of camera data, counted on a million
 * pixels spread over the file: within 2 % of all of them, without the
 * window reading 145 MB. The render worker's own is of all of them.
 */
export function cameraGain(linear: string): Promise<number> {
  let gain = gains.get(linear);
  if (!gain) {
    gain = countedGain(linear);
    gains.set(linear, gain);
    gain.catch(() => gains.delete(linear));
  }
  return gain;
}

async function countedGain(linear: string): Promise<number> {
  const file = assetBlob(linear);
  if (!file) throw new Error('This RAW’s camera data is missing.');
  const pixels = Math.floor((file.size - HEAD) / PIXEL);
  const run = Math.min(RUN, pixels);
  const count = Math.min(SAMPLES, Math.ceil(pixels / run));
  const parts = Array.from({ length: count }, (_, i) => {
    const from = count > 1 ? Math.round((i * (pixels - run)) / (count - 1)) : 0;
    const start = HEAD + from * PIXEL;
    return file.slice(start, start + run * PIXEL);
  });
  const data = new Uint16Array(await new Blob(parts).arrayBuffer());
  return rawGain({ width: data.length / 3, height: 1, data });
}
