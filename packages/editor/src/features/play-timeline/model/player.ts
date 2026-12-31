import { framePlan, frameStarts, type Timeline, timelineOf } from '@photo/doc';
import { fitSide, frameCount, type Size, stableStringify } from '@photo/engine';
import { create } from 'zustand';

import {
  layerFrame,
  momentPainter,
  type Photo,
  timelineSound,
  usePhotoStore,
} from '../../../entities/photo';
import { type FrameSet, type PieceSet, Pieces } from '../lib/pieces';

/*
 * Plays a photo's video timeline, or its frames, on a canvas, at its own
 * pace from the first press: each layer that moves is a picture drawn once (`Pieces`).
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

/** How large it is played, on its long side: the first that is as large as it is seen. */
const SIZES = [480, 720, 1080, 1600];
const PLAYED = 1600;
/** Bytes frames drawn whole take together at the most: a long video is played smaller. */
const HELD = 768 * 2 ** 20;
/** Seconds a sound is started ahead, so it starts when it says. */
const AHEAD = 0.05;

type Painter = {
  size: Size;
  paint: PieceSet['paint'];
  /** Draws every frame there is ahead, where a moment is drawn whole. */
  all?: () => Promise<void>;
  /** The frames of an animation. */
  frames?: FrameSet;
};

/** What is played: how long it is, and which picture of it shows when. */
type Film = {
  duration: number;
  total: number;
  indexAt: (t: number) => number;
  startOf: (index: number) => number;
};

function filmOf(photo: Photo | undefined): Film | null {
  const timeline = photo && timelineOf(photo)?.timeline;
  if (timeline) {
    const { duration, fps } = timeline;
    return {
      duration,
      total: frameCount(duration, fps),
      indexAt: (t) => Math.floor(t * fps + 1e-6),
      startOf: (index) => index / fps,
    };
  }
  const starts = photo && frameStarts(photo);
  if (!starts) return null;
  const total = starts.length - 1;
  return {
    duration: starts[total],
    total,
    indexAt: (t) => {
      const next = starts.findIndex((start) => start > t + 1e-6);
      return next < 0 ? total - 1 : next - 1;
    },
    startOf: (index) => starts[index],
  };
}

/** As large as it is played: the stage's size, less where every picture of it is held. */
const heldSize = (size: Size, total: number): Size => {
  const most = Math.sqrt(HELD / 4 / total / (size.width * size.height));
  return most < 1
    ? fitSide(size, Math.max(size.width, size.height) * most)
    : size;
};

/** A timeline with nothing on it. */
const NOTHING: Timeline = {
  duration: 5,
  fps: 30,
  height: null,
  format: 'mp4',
  quality: 80,
  fadeColor: '#000000',
  tracks: [],
};

let pieces: Pieces | null = null;
let painter: Painter | null = null;
/** What `painter` paints; another document is another. */
let painted: {
  photo: Photo;
  apart: readonly string[];
  played: number;
  done: Promise<Painter | null>;
} | null = null;
/** Layers with a picture of their own, though nothing moves them yet. */
let apart: readonly string[] = [];
let played = PLAYED;
/** What moments drawn whole are held by. */
let whole: { close: () => void } | null = null;
let audio: AudioContext | null = null;
let source: AudioBufferSourceNode | null = null;
let clock: { from: number; at: number } | null = null;
let frame = 0;
let turn = 0;
/** Called with each moment to be seen. */
const watching = new Set<() => void>();

/** The photo as something not done yet would have it, while that is tried. */
let trial: Photo | null = null;

const photoOf = (photoId: string | null) => {
  if (!photoId) return undefined;
  if (trial?.id === photoId) return trial;
  return usePhotoStore.getState().photos[photoId];
};

function drop() {
  whole?.close();
  whole = null;
}

/** Each moment drawn whole: the one shown as it is asked for, and all of them before it plays. */
async function wholeFrames(
  photo: Photo,
  timeline: Timeline,
  size: Size,
  isStill: () => boolean,
): Promise<Painter | null> {
  drop();
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (!context) return null;
  const own = new Map<number, ImageBitmap>();
  const maker = momentPainter(
    photo.id,
    timeline,
    layerFrame(photo),
    size,
    photo,
  );
  whole = {
    close: () => {
      maker.close();
      for (const picture of own.values()) picture.close();
      own.clear();
    },
  };
  const total = frameCount(timeline.duration, timeline.fps);
  const indexAt = (t: number) =>
    Math.min(total - 1, Math.max(0, Math.floor(t * timeline.fps + 1e-6)));
  /** One at a time: they are drawn on the one canvas. */
  let line: Promise<unknown> = Promise.resolve();
  const draw = (index: number) => {
    const drawing = line.then(async () => {
      if (own.has(index) || !isStill()) return;
      await maker.paint(index / timeline.fps, context);
      const picture = await createImageBitmap(canvas);
      if (isStill()) own.set(index, picture);
      else picture.close();
    });
    line = drawing.catch(() => {});
    return drawing;
  };
  let wanted: number | null = null;
  const ask = async (index: number) => {
    const isBusy = wanted !== null;
    wanted = index;
    if (isBusy) return;
    while (wanted !== null) {
      const next: number = wanted;
      await draw(next).catch(() => {});
      if (wanted === next) wanted = null;
      if (!own.has(next)) return;
    }
    for (const see of watching) see();
  };
  await draw(indexAt(now().time));
  let last: ImageBitmap | undefined;
  return {
    size,
    paint: (to, t) => {
      const index = indexAt(t);
      const picture = own.get(index);
      if (!picture) void ask(index);
      last = picture ?? last;
      if (last?.width) to.drawImage(last, 0, 0);
    },
    all: async () => {
      try {
        for (let i = 0; i < total && isStill() && now().isPlaying; i++) {
          await draw(i);
          set({ waiting: { done: i + 1, total } });
        }
      } finally {
        if (isStill()) set({ waiting: null });
      }
    },
  };
}

/** The frames of an animation, each a picture of its own; those that are the same are drawn once. */
async function stills(
  photo: Photo,
  own: Pieces,
  size: Size,
  total: number,
): Promise<FrameSet> {
  const plans = Array.from({ length: total }, (_, i) => framePlan(photo, i));
  let done = 0;
  const pictures = await Promise.all(
    own.draw(photo.id, plans, size).map(async (drawing) => {
      const picture = await drawing;
      done += 1;
      if (total > 1) set({ waiting: done < total ? { done, total } : null });
      return picture;
    }),
  );
  return {
    size,
    keyOf: (index) => stableStringify(plans[index]),
    paint: (to, index) => {
      const picture = pictures[index];
      if (picture) to.drawImage(picture.picture, picture.x, picture.y);
    },
  };
}

/** Gets the photo's timeline ready to be seen, as it is now. */
function prepare(photo: Photo): Promise<Painter | null> {
  if (
    painted?.photo.id === photo.id &&
    painted.photo.steps === photo.steps &&
    painted.photo.groups === photo.groups &&
    painted.apart === apart &&
    painted.played === played
  ) {
    return painted.done;
  }
  turn += 1;
  const own = turn;
  const isStill = () => own === turn;
  const make = async (): Promise<Painter | null> => {
    const film = filmOf(photo);
    const full = layerFrame(photo);
    const size = fitSide(full, played);
    const held = heldSize(size, film?.total ?? 1);
    pieces ??= new Pieces();
    const own = pieces;
    const { id } = photo;
    let made: Painter | null = null;
    if (film && !timelineOf(photo)) {
      const frames =
        (await own.frames(id, photo, full, size, apart)) ??
        (await stills(photo, own, held, film.total));
      made = {
        size: frames.size,
        frames,
        paint: (to, t) => {
          to.clearRect(0, 0, frames.size.width, frames.size.height);
          frames.paint(to, film.indexAt(t));
        },
      };
    } else if (film || apart.length) {
      // With nothing on it yet, what is about to be moved is drawn ahead.
      const timeline = timelineOf(photo)?.timeline ?? NOTHING;
      made = await own.timeline(id, photo, timeline, full, size, apart);
      if (!made && film)
        made = await wholeFrames(photo, timeline, held, isStill);
    }
    if (!isStill()) return null;
    painter = made;
    own.sweep();
    for (const see of watching) see();
    return made;
  };
  const done = make();
  done.catch(() => {
    if (isStill()) painted = null;
  });
  painted = { photo, apart, played, done };
  return done;
}

/** How large it is seen, in pixels of the screen on its long side: it is drawn no larger than needs be. */
export function seenAt(side: number) {
  const next = SIZES.find((size) => size >= side) ?? PLAYED;
  if (next === played) return;
  played = next;
  const photo = photoOf(now().photoId);
  if (photo) void prepare(photo).catch(() => {});
}

/** These layers are about to be moved: they follow the hand from the first. */
export function takeApart(ids: readonly string[]) {
  if (ids.join() === apart.join()) return;
  apart = ids;
  // Drawn whole, nothing is by itself.
  if (painter?.all) return;
  const photo = photoOf(now().photoId);
  if (photo) void prepare(photo).catch(() => {});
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
  const follow = (was?: Photo) => {
    const photo = photoOf(photoId);
    if (!photo) return;
    void prepare(photo).catch(() => {});
    const film = filmOf(photo);
    if (!film) {
      // What was on it is gone; with nothing on it yet, a moment is still gone to.
      if (was && filmOf(was)) {
        pauseTimeline();
        set({ time: 0, waiting: null });
      }
    } else if (now().time > film.startOf(film.total - 1)) {
      set({ time: film.startOf(film.total - 1) });
    }
    // Longer or shorter now, it goes on by the new length.
    const isOther = !!was && filmOf(was)?.duration !== film?.duration;
    if (now().isPlaying && (isOther || painter?.all)) {
      void start().catch(() => pauseTimeline());
    }
  };
  follow();
  const stop = usePhotoStore.subscribe((state, before) => {
    if (trial?.id === photoId) return;
    const is = state.photos[photoId];
    const was = before.photos[photoId];
    if (is?.steps !== was?.steps || is?.groups !== was?.groups) follow(was);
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
    trial = null;
    before = null;
    apart = [];
    set({ photoId: null, waiting: null });
  };
}

let before: { time: number; loops: boolean } | null = null;

/**
 * Plays the photo as an edit not made yet would have it, over and over,
 * and shows it from `from`; null: as it is again, where it stood.
 */
export function tryTimeline(photo: Photo | null, from = 0) {
  if (!photo) {
    if (!trial) return;
    const { id } = trial;
    trial = null;
    pauseTimeline();
    if (before) set(before);
    before = null;
    const own = photoOf(id);
    if (own) void prepare(own).catch(() => {});
    return;
  }
  before ??= { time: now().time, loops: now().loops };
  trial = photo;
  pauseTimeline();
  set({ time: from, loops: true });
  playTimeline();
}

/** Draws the moment it stands at, or `at`; false while there is nothing to draw it by. */
export function paintNow(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  at = now().time,
): boolean {
  if (!painter) return false;
  const { size } = painter;
  if (canvas.width !== size.width) canvas.width = size.width;
  if (canvas.height !== size.height) canvas.height = size.height;
  const context = canvas.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!context) return false;
  painter.paint(context, at);
  return true;
}

/** What frame `index` looks like, in a word: another once it is to be drawn again. Undefined while it can't be. */
export const frameKey = (index: number) => painter?.frames?.keyOf(index);

/** Draws frame `index` of an animation in the canvas' own size. */
export function paintFrame(canvas: HTMLCanvasElement, index: number) {
  const frames = painter?.frames;
  const context = frames && canvas.getContext('2d');
  if (!context) return;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.scale(
    canvas.width / frames.size.width,
    canvas.height / frames.size.height,
  );
  context.imageSmoothingQuality = 'medium';
  frames.paint(context, index);
}

/** Goes to a moment, playing on from there when it plays. */
export function seekTimeline(time: number) {
  // Before anything is on it, a moment can still be gone to.
  const film = filmOf(photoOf(now().photoId));
  const most = film ? film.startOf(film.total - 1) : time;
  set({ time: Math.max(0, Math.min(most, time)) });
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
  const film = filmOf(photo);
  if (!photo || !film) return pauseTimeline();
  const { duration } = film;
  silence();
  cancelAnimationFrame(frame);
  const at = time >= film.startOf(film.total - 1) ? 0 : time;
  const preparing = prepare(photo);
  const [ready, sound] = await Promise.all([
    preparing,
    timelineOf(photo)
      ? timelineSound(photo, duration).catch(() => undefined)
      : undefined,
  ]);
  await ready?.all?.();
  // Called off meanwhile, or another is got ready by now: that is played.
  if (!now().isPlaying) return;
  if (painted?.done !== preparing) return start();
  if (!ready) return pauseTimeline();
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
      const shown = film.indexAt(t);
      const index = Math.floor(gone / duration) * film.total + shown;
      if (index !== last) {
        if (last >= 0 && index > last + 1) {
          set({ missed: now().missed + (index - last - 1) });
        }
        last = index;
        set({ time: film.startOf(shown) });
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
