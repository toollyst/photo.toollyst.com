import {
  type Affine,
  getLayerSpec,
  isDistorted,
  type Placement,
  type Rect,
  type Size,
  type StepJob,
  stableStringify,
  type TimelineTrack,
  trackAt,
  translateAffine,
  VIEW_TRACK,
} from '@photo/engine';
import type { PhotoDocument, Step } from '../document';
import { seesThrough } from '../history/answer-seen';
import { aloneJobs, jobOf } from '../jobs';
import { groupAffine, placedBounds } from '../layers/transform';
import {
  BOARD_TOOL,
  groupSteps,
  isStepOn,
  ownStepOf,
  stepRows,
  zoneSpans,
} from '../read';
import { type BakePlan, reachesUnder, type Unit } from '../retouch/bake';
import { stepLayers } from '../step-layers';
import { animationOf, opacityOf, withOpacity } from './animation';
import { timelineOf, VIDEO_TOOL } from './timeline';

/*
 * A video timeline played as fast as it is: each layer that moves is drawn
 * once by itself, what doesn't between them once together, and a moment is
 * those pictures laid over each other, moved, turned, enlarged and faded.
 * It can be so where no layer over a moving one reads what is under it (an
 * adjustment, a blend); else a moment has to be drawn whole. A video
 * is its pictures as they come, in its layer's look.
 */

/** A video on the timeline: which step plays which file, and the box its pictures are put in. */
export type PlayFilm = {
  stepId: string;
  /** The file, and the picture that stands for it on the photo. */
  video: string;
  still: string;
  placement: Placement;
  /** How much of it shows by itself, 0–1, whatever its layer does. */
  alpha: number;
  /**
   * Its layer is those pictures and no more; else it has a look (a mask, a
   * style, something else on it), drawn by the piece's plan with any
   * picture for the video's.
   */
  isPlain: boolean;
};

/** A picture of its own on the timeline, over the ones before it. */
export type PlayPiece = {
  /** What it is drawn by. */
  plan: BakePlan;
  /** What moves it; null: it stays as it is. */
  moves: {
    id: string;
    track: TimelineTrack;
    /** The box it turns and grows about the middle of, 0–1; null: it has none and only fades. */
    box: Rect | null;
    /** Its own opacity, 0–100, where its keys don't say. */
    opacity: number;
  } | null;
  /** It is a video's pictures, one after another; where they are plain, there is nothing to draw by `plan`. */
  film?: PlayFilm;
};

/** A row of the layers as a bake takes it, and its id on the timeline. */
function unitsOf(photo: PhotoDocument): { id: string; unit: Unit }[] {
  const [start, end] = zoneSpans(photo).layer;
  return stepRows(photo, start, end).map((row) =>
    row.kind === 'group'
      ? {
          id: row.group.id,
          unit: {
            kind: 'group',
            group: row.group,
            steps: groupSteps(photo, row.group.id),
          },
        }
      : { id: row.step.id, unit: { kind: 'step', step: row.step } },
  );
}

/** What a video layer may be told and still be its file's pictures in a box. */
const OF_FILM = new Set([
  'video',
  'asset',
  'inPoint',
  'length',
  'speed',
  'keepsPitch',
  'volume',
  'placement',
  'opacity',
]);

/** Whether a step draws as one of its kind starts out, but for `own`. */
function isPlain(
  photo: PhotoDocument,
  step: Step,
  own: ReadonlySet<string>,
): boolean {
  const job = jobOf(photo, step);
  const [plain] = stepLayers({ ...step, values: {}, overrides: {} }) ?? [];
  const [layer] = job.layers;
  return (
    !job.clips &&
    job.layers.length === 1 &&
    Object.entries(layer.props).every(
      ([key, value]) =>
        own.has(key) ||
        stableStringify(value) === stableStringify(plain?.props[key]),
    )
  );
}

const OPACITY = new Set(['opacity']);

/** The one video on a layer, in a box; null where there is none, more, or its shape is bent. */
function filmIn(photo: PhotoDocument, unit: Unit): PlayFilm | null {
  const steps = (unit.kind === 'group' ? unit.steps : [unit.step]).filter(
    (step) => isStepOn(photo, step),
  );
  const videos = steps.filter((step) => step.toolId === VIDEO_TOOL);
  const [step] = videos;
  if (videos.length !== 1) return null;
  const isPlayed = steps.every(
    (each) =>
      each === step ||
      (each.toolId === BOARD_TOOL &&
        each.groupId === step.groupId &&
        isPlain(photo, each, OPACITY)),
  );
  const placement = jobOf(photo, step).layers[0]?.props.placement as
    | Placement
    | undefined;
  if (!placement || isDistorted(placement)) return null;
  return {
    stepId: step.id,
    video: String(step.values.video ?? ''),
    still: String(step.values.asset ?? ''),
    placement,
    alpha: 1,
    isPlain: isPlayed && isPlain(photo, step, OF_FILM),
  };
}

/** Every layer a job draws by: what it clips by, an instance's. */
const readBy = (jobs: readonly StepJob[]): string[] =>
  jobs.flatMap(({ clips = {} }) => [
    ...Object.keys(clips),
    ...Object.values(clips).flatMap(readBy),
  ]);

/**
 * The pictures a timeline is played by, bottom first; null when a moment
 * has to be drawn whole. `also`: layers with a picture of their own though
 * nothing moves them yet, so they can be at once.
 */
export function playPieces(
  photo: PhotoDocument,
  size?: Size,
  also: readonly string[] = [],
): PlayPiece[] | null {
  const tracks = timelineOf(photo)?.timeline.tracks ?? [];
  return piecesOf(photo, tracks, size, also);
}

/** A piece drawn larger than the picture is: so many times its pixels a side. */
export type FinePiece = PlayPiece & { times: number };

/** Twice as many pixels as it is seen by, so what goes along slowly doesn't shimmer. */
const SPARE = 2;
const MOST_TIMES = 4;
/** A side no piece is drawn past, in pixels. */
const MOST_SIDE = 8192;

/** A layer that counts in pixels would be another in a picture of more of them. */
const countsPixels = (job: StepJob): boolean =>
  job.layers.some((layer) =>
    Object.values(getLayerSpec(layer.kind)?.props ?? {}).some(
      (spec) => 'unit' in spec && spec.unit === 'px',
    ),
  ) || Object.values(job.clips ?? {}).some((clip) => clip.some(countsPixels));

/** The largest a track ever makes what is on it, 1 as it is. */
const largestBy = (track: TimelineTrack | undefined) =>
  Math.max(1, ...(track?.keys?.scale ?? []).map(({ value }) => value / 100));

/**
 * `playPieces` for a video of `video` pixels that is kept: each drawn with
 * enough pixels for the largest it is ever seen, as it would be drawn there
 * (letters and shapes stay sharp however near they come).
 */
export function finePieces(
  photo: PhotoDocument,
  size: Size,
  video: Size,
): FinePiece[] | null {
  const pieces = playPieces(photo, size);
  if (!pieces) return null;
  const view = timelineOf(photo)?.timeline.tracks.find(
    ({ id }) => id === VIEW_TRACK,
  );
  const most = Math.min(
    MOST_TIMES,
    Math.floor(MOST_SIDE / Math.max(size.width, size.height)),
  );
  const base = (video.width / size.width) * largestBy(view) * SPARE;
  const timesOf = ({ plan, moves, film }: PlayPiece) => {
    if (film) return 1;
    const wanted = base * largestBy(moves?.track);
    if (wanted <= 1 || most < 2) return 1;
    if ([...plan.under, ...plan.draw].some(countsPixels)) return 1;
    return wanted <= 2 || most < 4 ? 2 : 4;
  };
  const larger = new Map<number, PlayPiece[] | null>();
  return pieces.map((piece, i) => {
    const times = timesOf(piece);
    if (times === 1) return { ...piece, times };
    if (!larger.has(times)) {
      larger.set(times, playPieces(withPixels(photo, times), size));
    }
    const finer = larger.get(times)?.[i];
    return finer ? { ...finer, times } : { ...piece, times: 1 };
  });
}

/** The document on a picture of so many times the pixels a side. */
function withPixels(photo: PhotoDocument, times: number): PhotoDocument {
  const [start] = zoneSpans(photo).layer;
  const steps = [...photo.steps];
  steps.splice(start, 0, {
    id: `more-pixels-${times}`,
    toolId: 'layer:resize',
    values: { mode: 'scale', scale: times * 100 },
    enabled: true,
  });
  return { ...photo, steps };
}

/** The pictures an animation's frames are made of, as `playPieces`: what no frame changes is drawn together. */
export function framePieces(
  photo: PhotoDocument,
  size?: Size,
  also: readonly string[] = [],
): PlayPiece[] | null {
  const frames = animationOf(photo)?.animation.frames ?? [];
  const ids = new Set(
    frames.flatMap(({ changes }) => changes.map(({ id }) => id)),
  );
  // One a frame shows is drawn, though it is hidden in the document.
  const shown: PhotoDocument = {
    ...photo,
    steps: photo.steps.map((step) =>
      ids.has(step.id) && !step.enabled ? { ...step, enabled: true } : step,
    ),
    groups: Object.fromEntries(
      Object.entries(photo.groups).map(([id, group]) => [
        id,
        ids.has(id) && !group.enabled ? { ...group, enabled: true } : group,
      ]),
    ),
  };
  return piecesOf(
    shown,
    [...ids].map((id) => ({ id })),
    size,
    also,
  );
}

function piecesOf(
  photo: PhotoDocument,
  all: readonly TimelineTrack[],
  size: Size | undefined,
  also: readonly string[],
): PlayPiece[] | null {
  const [start, end] = zoneSpans(photo).layer;
  const under = (to: number) =>
    photo.steps.slice(0, to).map((step) => jobOf(photo, step));
  const still = (to: number): PlayPiece => ({
    plan: { under: under(to), draw: [], clear: false },
    moves: null,
  });
  const tracks = new Map(
    all.filter(({ id }) => id !== VIEW_TRACK).map((track) => [track.id, track]),
  );
  // A layer's own step stands for the layer.
  const trackOf = (id: string) =>
    tracks.get(id) ??
    tracks.get(ownStepOf(photo, id)?.id ?? '') ??
    (also.includes(id) ? { id } : undefined);
  const units = unitsOf(photo);
  const plays = timelineOf(photo) !== null;
  const films = new Map(
    plays
      ? units.flatMap(({ id, unit }) => {
          const film = filmIn(photo, unit);
          return film ? [[id, film] as const] : [];
        })
      : [],
  );
  const moving = new Set(
    units.flatMap(({ id }) => (trackOf(id) || films.has(id) ? [id] : [])),
  );
  const isMoving = (id: string) => {
    const step = photo.steps.find((each) => each.id === id);
    return moving.has(id) || (!!step?.groupId && moving.has(step.groupId));
  };
  const filmed = new Set([...films.values()].map(({ stepId }) => stepId));
  // Something on a layer moves by itself, or a video plays with a look of
  // its own: not one picture.
  const isWhole = photo.steps.slice(start, end).some((step) => {
    if (!isStepOn(photo, step)) return false;
    if (step.toolId === VIDEO_TOOL && plays) return !filmed.has(step.id);
    return (
      tracks.has(step.id) &&
      !units.some(({ id }) => trackOf(id)?.id === step.id)
    );
  });
  const isInner = [...tracks.keys()].some(
    (id) => photo.groups[id] && !units.some((each) => each.id === id),
  );
  if (isWhole || isInner) return null;

  const pieces: PlayPiece[] = [];
  /** Rows that stay, drawn together once one that moves is over them. */
  let laid: { id: string; unit: Unit }[] = [];
  const first = units.findIndex(({ id }) => moving.has(id));
  const at = (unit: Unit) =>
    photo.steps.indexOf(unit.kind === 'group' ? unit.steps[0] : unit.step);
  pieces.push(still(first < 0 ? end : at(units[first].unit)));
  if (first < 0) return pieces;

  /** A row drawn by itself on nothing, or null when what is under it shows in it. */
  const alone = (id: string, unit: Unit): StepJob[] | null => {
    if (reachesUnder(photo, unit)) return null;
    const jobs = aloneJobs(photo, id);
    const reads = jobs.some(({ layers }) => layers.some(seesThrough));
    return reads || readBy(jobs).some(isMoving) ? null : jobs;
  };
  const lay = () => {
    if (!laid.length) return true;
    const draw: StepJob[] = [];
    for (const { id, unit } of laid) {
      const jobs = alone(id, unit);
      if (!jobs) return false;
      draw.push(...jobs);
    }
    pieces.push({
      plan: { under: under(at(laid[0].unit)), draw, clear: true },
      moves: null,
    });
    laid = [];
    return true;
  };
  for (const { id, unit } of units.slice(first)) {
    const [own] = unit.kind === 'group' ? unit.steps : [unit.step];
    if (!own || !isStepOn(photo, own)) continue;
    const film = films.get(id);
    const track = trackOf(id) ?? (film ? { id } : undefined);
    if (!track) {
      laid.push({ id, unit });
      continue;
    }
    if (!lay()) return null;
    const target = ownStepOf(photo, id)?.id ?? id;
    const box = placedBounds(photo, [id], size);
    const opacity = opacityOf(photo, id);
    if (film?.isPlain) {
      if (reachesUnder(photo, unit)) return null;
      const inner =
        target === film.stepId ? 100 : opacityOf(photo, film.stepId);
      pieces.push({
        plan: { under: [], draw: [], clear: true },
        moves: { id, track, box, opacity },
        film: { ...film, alpha: inner / 100 },
      });
      continue;
    }
    const full: PhotoDocument = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === target ? withOpacity(step, 100) : step,
      ),
    };
    const draw = alone(id, unit) && aloneJobs(full, id);
    if (!draw) return null;
    pieces.push({
      plan: { under: under(at(unit)), draw, clear: true },
      moves: { id, track, box, opacity },
      ...(film ? { film } : {}),
    });
  }
  return lay() ? pieces : null;
}

/** A piece at a moment: how it is laid, in pixels of the frame, and how much of it shows. */
export type PieceState = {
  affine: Affine | null;
  /** 0–1. */
  alpha: number;
  /** A color it is covered by as it fades with one, and how much, 0–1. */
  cover: { color: string; amount: number } | null;
};

/** How a piece that moves is at `t`; null while its clip is off. The timeline's own reading of a moment (`timelineDocument`). */
export function pieceAt(
  { track, box, opacity }: NonNullable<PlayPiece['moves']>,
  t: number,
  duration: number,
  size: Size,
): PieceState | null {
  const state = trackAt(track, t, duration);
  if (!state.shown) return null;
  const color =
    state.fading === 'in'
      ? track.fadeInColor
      : state.fading === 'out'
        ? track.fadeOutColor
        : undefined;
  const scale = state.scale / 100;
  const isMoved =
    state.x || state.y || state.rotation || Math.abs(scale - 1) > 1e-6;
  const width = (box?.width ?? 0) * scale;
  const height = (box?.height ?? 0) * scale;
  return {
    affine:
      box && isMoved
        ? groupAffine({
            from: box,
            to: {
              x: box.x + (box.width - width) / 2 + state.x,
              y: box.y + (box.height - height) / 2 + state.y,
              width,
              height,
            },
            rotation: state.rotation,
            size,
          })
        : null,
    alpha: ((state.opacity ?? opacity) / 100) * (color ? 1 : state.fade),
    cover: color ? { color, amount: 1 - state.fade } : null,
  };
}

/** How a piece is in frame `index` of an animation; null where it is hidden. The frames' own reading (`frameDocument`). */
export function pieceInFrame(
  photo: PhotoDocument,
  { id, opacity }: NonNullable<PlayPiece['moves']>,
  index: number,
  size: Size,
): PieceState | null {
  const change = animationOf(photo)?.animation.frames[index]?.changes.find(
    (each) => each.id === id || each.id === ownStepOf(photo, id)?.id,
  );
  const own = photo.groups[id] ?? photo.steps.find((each) => each.id === id);
  if (change?.hidden ?? !own?.enabled) return null;
  const { dx = 0, dy = 0 } = change ?? {};
  return {
    affine:
      dx || dy ? translateAffine(dx * size.width, dy * size.height) : null,
    alpha: (change?.opacity ?? opacity) / 100,
    cover: null,
  };
}
