import type { Size } from '../core/types';
import type { LayerScene, RenderContext } from '../layers/define';
import { photoRefs } from '../layers/refs';
import type { PixelBox } from '../retouch/pixels';
import type { Answering } from './models/answering';
import type { KnownAnswers, StepAnswer } from './models/kept-answer';
import type {
  OutputReport,
  PartReport,
  PreviewReport,
  SeenPart,
  StepFailure,
  StepJob,
  StepReport,
} from './protocol';
import type { Spill } from './scratch';
import type { Pace } from './screen/part-pace';
import type { GivenRubs } from './strokes/area-rub';
import type { DrawnEffect } from './style';

/*
 * Worker only. What the render worker holds: every open photo's pixels (the
 * decoded source and the result of each step as an ImageBitmap) and the
 * assets' pixels, with the types the worker's modules pass between them.
 * Who may let pixels go, and when, is `cache.ts`.
 */

/** What `output` layers set; carried from step to step. */
export type Settings = Pick<
  RenderContext,
  'output' | 'split' | 'pdf' | 'artboards'
>;

export const NO_SETTINGS: Settings = {
  output: null,
  split: null,
  pdf: null,
  artboards: null,
};

/**
 * Pixels after a step, and the output settings so far. `soFar`: they aren't
 * finished (a long layer is at work under them), which of its pictures
 * they are (`OnScreen.came`).
 */
export type Node = { bitmap: ImageBitmap; settings: Settings; soFar?: number };

export type Entry = {
  chain: string;
  /** `null` once let go to save memory; computed again when needed. */
  bitmap: ImageBitmap | null;
  settings: Settings;
  report: StepReport;
  used: number;
  /** The pixels on the disk's scratch, read back when they were let go. */
  spill?: Spill | null;
};

/** A step computed on the preview copy. */
type Preview = {
  chain: string;
  bitmap: ImageBitmap | null;
  settings: Settings;
  used: number;
  /** Not finished: one of the pictures on its way (`Node.soFar`). */
  soFar?: number;
  /** The preview it was drawn on, and the step alone: the same on the same is the same picture. */
  from: ImageBitmap;
  own: string;
};

/** A picture, and what it was made from. */
type KeyedPicture = { key: string; bitmap: ImageBitmap };

/** What is still to be drawn of what the screen shows of the picture after a step. */
export type PartLeft = {
  chain: string;
  index: number;
  /** All that the screen shows, in the picture's pixels, and what of it is still to come. */
  all: PixelBox;
  pieces: PixelBox[];
  /** It is being drawn. */
  taken?: boolean;
};

/** What is on the screen of a photo shown at 100 % and over (`part.ts`). */
export type OnScreen = {
  /** The part of the picture after a step, and what shows there; null while it is shown smaller. */
  seen: SeenPart | null;
  /** Tells the last run's window of that part, drawn in the photo's own pixels. */
  tell: ((report: PartReport) => void) | null;
  /** The last run's previews, drawn again as a long layer under them goes on: where they are told, and what it says. */
  previewing: Pick<Work, 'status' | 'progress' | 'preview'> | null;
  /** Tells the last run's window which models' answers its steps are drawn with. */
  drew: ((answers: StepAnswer[]) => void) | null;
  /** Draws what the screen shows again, there being more of it (in `box` alone, of the picture at full size). */
  redraw: ((box?: PixelBox, all?: boolean) => void) | null;
  /** How many times there was more: what was drawn before the last isn't finished, nor the latest. */
  came: number;
  /** It is being drawn again, apart from a run (`screen.ts`). */
  drawing: boolean;
  /** What of it is drawn so in the photo's own pixels now: done with that, whether or not it came to anything. */
  again: Promise<void> | null;
  /** Smaller copies of the whole picture under a step, for parts judged by it, by step id. */
  overalls: Map<string, KeyedPicture>;
  /**
   * The part last cut out of the picture under what changes: the same
   * bitmap while the view stays, so a layer finds what it worked out of it.
   */
  cut: KeyedPicture | null;
  /** Its middle was drawn, and what is round it is still to be (`showRest`). */
  left: PartLeft | null;
  /** How fast the value being dragged is drawn there. */
  pace: Pace | null;
  /** What pictures of the last runs were made from but for what shows only in pixels (`PhotoState.grounds`), by chain. */
  grounds: Map<string, string>;
};

export type PhotoState = {
  /** The models' answers its steps were drawn with (`drew.ts`), by what each was made from. */
  drew?: Map<string, readonly StepAnswer[]>;
  /** What of the answers it had before the last run may go by. */
  known?: KnownAnswers;
  /** Hears each answer used for what is selected on it (`selecting`). */
  told?: (answer: StepAnswer) => void;
  blob: Blob;
  sourceType: string;
  /** Its source drawn, where it isn't a file's but another photo's pixels. */
  drawn?: () => Promise<ImageBitmap>;
  /** Set when the file was scaled down to fit this device. */
  original?: Size;
  /** The decoded source; `null` until decoded or once let go. */
  source: ImageBitmap | null;
  /** The decoded source on the disk's scratch, read back instead of decoding again. */
  sourceSpill?: Spill | null;
  decoding: Promise<ImageBitmap> | null;
  /** The source's size, known once it is decoded. */
  size: Size | null;
  /** The source scaled down for previews; `null` until made or once let go. */
  proxy: ImageBitmap | null;
  /** Steps computed on `proxy`, by step id. */
  previews: Map<string, Preview>;
  /** Ends a run's wait before its full-size pass, when a newer run arrives. */
  wake: (() => void) | null;
  /** Whether the screen asks for its pictures, once that is known, and what goes on once it took one (`first-picture.ts`). */
  asked?: boolean;
  taken?: (() => void) | null;
  /** What strokes that select took, found under the hand by the selection worker (`areaRubbed`). */
  rubs?: GivenRubs;
  revision: number;
  /** The run (its revision) a download waits for: nothing is drawn in it for the screen alone. */
  hurried?: number;
  /** The last run's steps and their chains, to compute let-go pixels again. */
  jobs: StepJob[];
  chains: string[];
  /** What each step's picture is made from but for what shows only in the photo's own pixels: two alike are the same picture to the eye, but for the finest of it. */
  grounds?: string[];
  steps: Map<string, Entry>;
  /**
   * Reports of steps computed before, by chain, so going back (an undo) to
   * pixels the output cache still has reports each step as it was then.
   */
  reports: Map<string, StepReport>;
  /**
   * Tells the last run's window of a step as its pixels are kept, whoever
   * computed it: this run, one it replaced, or a frame. `null` until a run.
   */
  tell: ((report: StepReport) => void) | null;
  /** Steps being computed, by chain, so a run and a frame never compute one twice. */
  computing: Map<string, Promise<Node>>;
  /** The last run's result, for other photos that combine this one. */
  final: { chain: string; bitmap: ImageBitmap | null } | null;
  /** The last encoded output, reused while the result doesn't change. */
  output: {
    chain: string;
    report: OutputReport;
    failed: StepFailure[];
  } | null;
  /**
   * Runs one at a time, in order. A run that is replaced stops waiting on
   * what it computes (`replaced`), so the next one starts right away and a
   * long step both still want carries on for it (`computing`).
   */
  queue: Promise<void>;
  /** Called when a newer run arrives or the photo closes (`replaceRuns`). */
  replaced: Set<() => void>;
  /** Steps' previews being computed, by chain, as `computing` for full size. */
  previewing: Map<string, Promise<Node>>;
  /** What is on the screen at 100 % and over (`part.ts`); not there until something is. */
  screen?: OnScreen;
  used: number;
  dropped: boolean;
};

export const photos = new Map<string, PhotoState>();

/**
 * Assets (pixels kept apart from the steps), by id. An id always means the
 * same pixels, so every photo shares them. The file stays; the decoded
 * pixels are a cache like the steps', let go under memory pressure.
 */
export type AssetState = {
  blob: Blob;
  bitmap: ImageBitmap | null;
  decoding: Promise<ImageBitmap> | null;
  used: number;
};

export const assets = new Map<string, AssetState>();

let clock = 0;
export const tick = () => ++clock;

/** What is on the photo's screen, made the first time it is asked. */
export function screenOf(photo: PhotoState): OnScreen {
  photo.screen ??= {
    seen: null,
    tell: null,
    previewing: null,
    drew: null,
    redraw: null,
    came: 0,
    drawing: false,
    again: null,
    overalls: new Map(),
    cut: null,
    left: null,
    pace: null,
    grounds: new Map(),
  };
  return photo.screen;
}

/** Thrown to stop work a newer run replaced. Never reported. */
export const STALE = new Error('stale');

/** What a step tells as it is computed, asks, and is told of its photo (`RenderContext`). */
export type Telling = Pick<
  RenderContext,
  'status' | 'progress' | 'check' | 'desk'
> &
  Pick<Work, 'answers'>;

/** Telling no one, and wanted to the end: a bench's or a test's step. */
export const SILENT: Telling = {
  status: () => {},
  progress: () => {},
  check: () => {},
};

/**
 * Calls whoever waits on a run of `photo` that a newer run (or closing the
 * photo) replaces, once: they let go of what they wait on (`run.ts`).
 */
export function replaceRuns(photo: PhotoState) {
  const waiting = [...photo.replaced];
  photo.replaced.clear();
  for (const each of waiting) each();
}

export const message = (error: unknown) =>
  error instanceof Error ? error.message : 'This step failed.';

export type Work = {
  /** False once the work was replaced; it then stops at the next await. */
  live: () => boolean;
  /**
   * Between two steps: room for what came meanwhile (`breather`). For work
   * that gives way to anything else, which it hears of only then.
   */
  rest?: () => Promise<void>;
  status: RenderContext['status'];
  /** How far a long layer is (`RenderContext.progress`), and which step's it is; nothing is told when left out. */
  progress?: (
    ...how: [...Parameters<RenderContext['progress']>, step?: string]
  ) => void;
  /**
   * Throws (`STALE`) when the step being computed is no longer wanted
   * (`RenderContext.check`): set for each step as it is computed.
   */
  check?: RenderContext['check'];
  /** The photo it is for, as the step being computed is told of it (`desk.ts`). */
  desk?: RenderContext['desk'];
  /** Where models' answers for the photo's steps are found, and who hears of those used; left out, they are found by their pixels alone. */
  answers?: Answering;
  /**
   * Hears each step that couldn't be drawn, and why: what is drawn is
   * without it. A layer a step clips by, or draws again, that fails is the
   * step's own failure.
   */
  failed?: (stepId: string, why: string) => void;
  /** Hears the pictures the style of the layer whose own step is `of` is made of. */
  effects?: { of: string; tell: (drawn: DrawnEffect) => void };
  /** Hears the photos a merge found no place for (`RenderContext.leftOut`). */
  leftOut?: RenderContext['leftOut'];
  /** Reports each preview computed for a step whose full-size result is out of date. */
  preview?: (report: PreviewReport) => void;
  /**
   * The photos whose steps are being computed on the way here: the photo
   * itself, and any computed back for another (its pixels let go). A photo
   * a step reads is computed again as it was edited, never its file
   * (`shownPixels`); one of these read again is a circle, an error (RT-46).
   */
  restoring?: ReadonlySet<string>;
  /**
   * Drawing layers alone on a clear picture (what a mask clips by): the
   * picture their own masks look at, as the layer using them sees it.
   */
  seen?: ImageBitmap;
  /**
   * The photo's run the steps are drawn in: its jobs, and the picture under
   * job n at this run's size. A layer a step clips by that lies under the
   * step has its own masks read the picture under it, as in the photo.
   */
  place?: { jobs: StepJob[]; under: (index: number) => Promise<Node> };
  /** The photo the steps are drawn in, from its first, and its own picture (`scene.ts`): what a layer asks how far things are. */
  scene?: {
    jobs: readonly StepJob[];
    /** The photo's size, whatever size it is drawn at. */
    size: Size;
    own: LayerScene['own'];
  };
};

/** Other photos a step reads: its layers', and those of what it clips by. */
export const jobRefs = (step: StepJob): string[] => [
  ...photoRefs(step.layers),
  ...Object.values(step.clips ?? {})
    .flat()
    .flatMap(jobRefs),
];
