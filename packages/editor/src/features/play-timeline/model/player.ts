import { type Timeline, timelineOf } from '@photo/doc';
import { fitSide, frameCount, type Size } from '@photo/engine';
import { create } from 'zustand';

import {
  layerFrame,
  momentPainter,
  type Photo,
  timelineSound,
  usePhotoStore,
} from '../../../entities/photo';
import { type PieceSet, Pieces } from '../lib/pieces';

/*
 * Plays a photo's video timeline on a canvas, at its own pace from the
 * first press: each layer that moves is a picture drawn once (`Pieces`).
 * Where the layers can't be taken apart so, each frame is drawn whole ahead
 * of time, and playing starts once they all are. Time goes by the sound
 * when there is one, so what is seen and heard stay together.
 */

type PlayerState = {
  photoId: string | null;
  /** Seconds on the timeline, where it stands or plays. */
  time: number;
  isPlaying: boolean;
  /** From the start again at the end. */
  loops: boolean;
  /** Frames drawn whole of those there are, while they are got ready; null: nothing to wait for. */
  waiting: { done: number; total: number } | null;
  /** Frames that came too late to be seen since it last started. */
  missed: number;
};

export const usePlayer = create<PlayerState>()(() => ({
  photoId: null,
  time: 0,
  isPlaying: false,
  loops: true,
  waiting: null,
  missed: 0,
}));

const { getState: now, setState: set } = usePlayer;

/** As large as a stage is looked at while it plays, on its long side. */
const PLAYED = 1600;
/** Seconds a sound is started ahead, so it starts when it says. */
const AHEAD = 0.05;

type Painter = {
  size: Size;
  paint: PieceSet['paint'];
  /** Frames are drawn ahead: this one is there. */
  has?: (frame: number) => boolean;
};

let pieces: Pieces | null = null;
let painter: Painter | null = null;
/** What `painter` paints; another document is another. */
let painted: { photo: Photo; done: Promise<Painter | null> } | null = null;
let frames: Map<number, ImageBitmap> | null = null;
let audio: AudioContext | null = null;
let source: AudioBufferSourceNode | null = null;
let clock: { from: number; at: number } | null = null;
let frame = 0;
let turn = 0;
/** Called with each moment to be seen. */
const watching = new Set<() => void>();

const photoOf = (photoId: string | null) =>
  photoId ? usePhotoStore.getState().photos[photoId] : undefined;

function drop() {
  for (const picture of frames?.values() ?? []) picture.close();
  frames = null;
}

/** Every frame drawn whole, one after another. */
async function wholeFrames(
  photo: Photo,
  timeline: Timeline,
  size: Size,
  isStill: () => boolean,
): Promise<Painter | null> {
  drop();
  const own = new Map<number, ImageBitmap>();
  frames = own;
  const total = frameCount(timeline.duration, timeline.fps);
  const whole = momentPainter(photo.id, timeline, layerFrame(photo), size);
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (!context) return null;
  try {
    for (let i = 0; i < total; i++) {
      if (!isStill()) return null;
      await whole.paint(i / timeline.fps, context);
      own.set(i, await createImageBitmap(canvas));
      set({ waiting: { done: i + 1, total } });
      for (const see of watching) see();
    }
  } finally {
    whole.close();
    if (isStill()) set({ waiting: null });
  }
  return {
    size,
    has: (i) => own.has(i),
    paint: (to, t) => {
      const picture = own.get(
        Math.min(total - 1, Math.max(0, Math.floor(t * timeline.fps + 1e-6))),
      );
      if (picture) to.drawImage(picture, 0, 0);
    },
  };
}

/** Gets the photo's timeline ready to be seen, as it is now. */
function prepare(photo: Photo): Promise<Painter | null> {
  if (painted?.photo.steps === photo.steps && painted.photo.id === photo.id) {
    return painted.done;
  }
  turn += 1;
  const own = turn;
  const isStill = () => own === turn;
  const make = async (): Promise<Painter | null> => {
    const found = timelineOf(photo);
    if (!found) return null;
    const { timeline } = found;
    const full = layerFrame(photo);
    const size = fitSide(full, PLAYED);
    pieces ??= new Pieces();
    const made =
      (await pieces.ready(photo.id, photo, timeline, full, size)) ??
      (await wholeFrames(photo, timeline, size, isStill));
    if (!isStill()) return null;
    painter = made;
    for (const see of watching) see();
    return made;
  };
  const done = make();
  done.catch(() => {
    if (isStill()) painted = null;
  });
  painted = { photo, done };
  return done;
}

/** Follows a photo while its timeline is looked at; returns how to stop. */
export function watchTimeline(photoId: string, see: () => void): () => void {
  if (now().photoId !== photoId) {
    pauseTimeline();
    painter = null;
    painted = null;
    set({ photoId, time: 0, waiting: null });
  }
  watching.add(see);
  const follow = () => {
    const photo = photoOf(photoId);
    if (photo) void prepare(photo).catch(() => {});
  };
  follow();
  const stop = usePhotoStore.subscribe((state, before) => {
    if (state.photos[photoId]?.steps !== before.photos[photoId]?.steps) {
      follow();
    }
  });
  return () => {
    stop();
    watching.delete(see);
    if (watching.size) return;
    pauseTimeline();
    turn += 1;
    painter = null;
    painted = null;
    drop();
    pieces?.close();
    pieces = null;
    set({ photoId: null, waiting: null });
  };
}

/** Draws the moment it stands at; false while there is nothing to draw it by. */
export function paintNow(canvas: HTMLCanvasElement): boolean {
  if (!painter) return false;
  const { size } = painter;
  if (canvas.width !== size.width) canvas.width = size.width;
  if (canvas.height !== size.height) canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) return false;
  painter.paint(context, now().time);
  return true;
}

/** Goes to a moment, playing on from there when it plays. */
export function seekTimeline(time: number) {
  const photo = photoOf(now().photoId);
  const duration = (photo && timelineOf(photo)?.timeline.duration) ?? 0;
  set({ time: Math.min(duration, Math.max(0, time)) });
  for (const see of watching) see();
  if (now().isPlaying) void start();
}

function silence() {
  source?.stop();
  source?.disconnect();
  source = null;
}

export function pauseTimeline() {
  cancelAnimationFrame(frame);
  silence();
  clock = null;
  if (now().isPlaying) set({ isPlaying: false });
}

/** Seconds since it started, by the sound's clock when it sounds. */
const elapsed = () =>
  clock
    ? (audio && source ? audio.currentTime : performance.now() / 1000) -
      clock.from
    : 0;

async function start() {
  const { photoId, time, loops } = now();
  const photo = photoOf(photoId);
  const found = photo && timelineOf(photo);
  if (!photo || !found) return;
  const { duration, fps } = found.timeline;
  silence();
  cancelAnimationFrame(frame);
  const at = time >= duration - 1 / fps ? 0 : time;
  const [ready, sound] = await Promise.all([
    prepare(photo),
    timelineSound(photo, duration).catch(() => undefined),
  ]);
  if (!ready || !now().isPlaying) return;
  if (sound) {
    audio ??= new AudioContext();
    await audio.resume();
    source = audio.createBufferSource();
    source.buffer = sound;
    source.loop = loops;
    source.loopEnd = duration;
    source.connect(audio.destination);
    source.start(audio.currentTime + AHEAD, at);
  }
  clock = {
    from: sound && audio ? audio.currentTime + AHEAD : performance.now() / 1000,
    at,
  };
  let last = -1;
  const tick = () => {
    if (!clock || !now().isPlaying) return;
    const gone = clock.at + Math.max(0, elapsed());
    if (gone >= duration && !now().loops) {
      pauseTimeline();
      set({ time: 0 });
    } else {
      const t = gone % duration;
      // A frame at a time, as the video has them.
      const index = Math.floor(gone * fps + 1e-6);
      if (index !== last) {
        if (last >= 0 && index > last + 1) {
          set({ missed: now().missed + (index - last - 1) });
        }
        last = index;
        set({ time: Math.floor(t * fps + 1e-6) / fps });
        for (const see of watching) see();
      }
      frame = requestAnimationFrame(tick);
    }
  };
  frame = requestAnimationFrame(tick);
}

/** Plays from where it stands, or from the start at the end. */
export function playTimeline() {
  if (now().isPlaying || !now().photoId) return;
  set({ isPlaying: true, missed: 0 });
  void start().catch(() => pauseTimeline());
}

export const togglePlaying = () =>
  now().isPlaying ? pauseTimeline() : playTimeline();

/** Plays round and round, or once. */
export function loopTimeline(loops: boolean) {
  set({ loops });
  if (now().isPlaying) void start();
}
