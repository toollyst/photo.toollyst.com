import type { Size } from '../core/types';
import type { RenderContext } from '../layers/define';
import { bringsLight } from '../layers/light';
import { photoRefs } from '../layers/refs';
import type { Picture } from './gpu/picture';
import type { GpuSettings } from './gpu/renderer';
import {
  CHANGED_MEANWHILE,
  type Failure,
  type OutputReport,
  type PreviewReport,
  type StepFailure,
  type StepJob,
  type StepReport,
} from './protocol';
import type { Surface } from './surface';

/*
 * Worker only. What the render worker holds: every open photo's pixels (the
 * decoded source and the result of each step as a surface of GPU
 * pictures, `surface.ts`) and the assets' files, with the types the
 * worker's modules pass between them. Who may let pixels go, and when, is
 * `cache.ts`.
 */

/** What `output` layers set; carried from step to step. */
export type Settings = GpuSettings;

export const NO_SETTINGS: Settings = {
  output: null,
  split: null,
  pdf: null,
  artboards: null,
};

/** Pixels after a step, and the output settings so far. */
export type Node = { surface: Surface; settings: Settings };

/**
 * A board's own picture after a step on it, before the board is styled
 * and laid over what is under it: the board's next step goes on from it
 * instead of drawing the board again from its first (`computeBoard`).
 * `null` once let go: the board is then drawn from its first again.
 */
export type BoardSoFar = {
  surface: Surface | null;
  settings: Settings;
  /** Its steps so far that couldn't be drawn. */
  failed: StepFailure[];
};

export type Entry = {
  chain: string;
  /** `null` once let go to save memory; read back or computed again when needed. */
  surface: Surface | null;
  settings: Settings;
  /**
   * What the step reports, its thumbnail read back and encoded while the
   * steps after it are computed (`computeAt`): the GPU never waits on it.
   */
  report: Promise<StepReport>;
  used: number;
  /** The pixels on the disk's scratch (a surface of spills), read back when they were let go. */
  spill?: Surface | null;
  /** On a board with a step after it: the board's own picture so far. */
  board?: BoardSoFar;
};

/** A step computed on the preview copy. */
type Preview = {
  chain: string;
  surface: Surface | null;
  settings: Settings;
  used: number;
  board?: BoardSoFar;
};

export type PhotoState = {
  blob: Blob;
  sourceType: string;
  /** Bits a sample of the file the photo came from, when more than 8: what an output's Auto depth writes. */
  sourceBits?: number;
  /** Its file's light past white is read (a gain map's, a float file's). */
  readsLight?: boolean;
  /** That file has some: an HDR photo (`isHdr`). */
  sourceHdr?: boolean;
  /**
   * Another photo whose last result is this one's source, as the engine
   * has it (floats, past white and outside sRGB): a file made from a
   * finished picture (Export, a smaller copy). `blob` is that result's
   * file, decoded when the other photo is gone.
   */
  from?: string;
  /** Set when the file was scaled down to fit this device. */
  original?: Size;
  /** The decoded source; `null` until decoded or once let go. */
  source: Surface | null;
  /** The decoded source on the disk's scratch, read back instead of decoding again. */
  sourceSpill?: Surface | null;
  decoding: Promise<Surface> | null;
  /** The source's size, known once it is decoded. */
  size: Size | null;
  /** The source scaled down for previews; `null` until made or once let go. */
  proxy: Surface | null;
  /** Steps computed on `proxy`, by step id. */
  previews: Map<string, Preview>;
  /** Ends a run's wait before its full-size pass, when a newer run arrives. */
  wake: (() => void) | null;
  revision: number;
  /** The last run's steps and their chains, to compute let-go pixels again. */
  jobs: StepJob[];
  chains: string[];
  steps: Map<string, Entry>;
  /**
   * Reports of steps computed before, by chain, so going back (an undo) to
   * pixels the output cache still has reports each step as it was then.
   */
  reports: Map<string, StepReport>;
  /** Steps being computed, by chain, so a run and a frame never compute one twice. */
  computing: Map<string, Promise<Node>>;
  /**
   * The last run's result, for other photos that combine this one; where
   * it went on the scratch (`spill`) when no step of its holds it any more.
   */
  final: {
    chain: string;
    surface: Surface | null;
    spill?: Surface | null;
  } | null;
  /** Why the last run failed, until the next one starts (`OtherFailed`). */
  failed?: Failure | null;
  /** Runs asked for and not yet ended: what waits on the photo waits only while there are some (`untilRead`). */
  pending?: number;
  /**
   * Its result stays on the GPU till it closes: a run only for its file
   * (Export), whose file and measures are asked for right after it, never
   * waiting on memory.
   */
  keep?: boolean;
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
  used: number;
  dropped: boolean;
};

export const photos = new Map<string, PhotoState>();

/**
 * Whether the photo brought in light past white, from its file or by a
 * layer of its last run that shows: an 8-bit screen, a thumbnail and every
 * file of up to 16 bits then show its SDR picture (`sdrPicture`), where
 * any other photo's is cut at white.
 */
export const isHdr = (photo: PhotoState): boolean =>
  photo.sourceHdr === true ||
  photo.jobs.some((job) => job.enabled && job.layers.some(bringsLight));

/**
 * Assets (pixels kept apart from the steps), by id. An id always means the
 * same pixels, so every photo shares them. The file stays; the decoded
 * pixels are a cache like the steps', let go under memory pressure: on
 * the GPU (`gpu/asset-pictures.ts`), and in 8 bits for what draws an
 * area's shape from one (`bitmap`).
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

/** Thrown to stop work a newer run replaced. Never reported. */
export const STALE = new Error('stale');

/**
 * Thrown by a step that reads another photo between two of its results
 * (its steps, or the photos they read, changed since its last one, which
 * is gone): it shows nothing and keeps nothing. Whoever asked waits for
 * that photo's run (`on`) to end and asks again (`untilRead`): a run, a
 * frame, a file.
 */
export class Waiting extends Error {
  /** The photo whose run it waits for; null when it closed. */
  constructor(readonly on: PhotoState | null) {
    super('waiting');
  }
}

/** Waits for `photo`'s run (`Waiting`). */
export const waitingOn = (photo: PhotoState | null | undefined) =>
  new Waiting(photo ?? null);

/** What settles the next time each photo's run ends, a run of it is asked for or it closes (`changed`). */
const changes = new WeakMap<
  PhotoState,
  { wait: Promise<void>; end: () => void }
>();

/** Settles the next time `photo` changes (`changed`). */
function changeOf(photo: PhotoState): Promise<void> {
  let change = changes.get(photo);
  if (!change) {
    let end = () => {};
    const wait = new Promise<void>((done) => {
      end = done;
    });
    change = { wait, end };
    changes.set(photo, change);
  }
  return change.wait;
}

/**
 * `photo`'s run ended, a run of it was asked for, or it closed: what
 * waits on it (`untilRead`) asks again; what waits on other photos goes
 * on waiting.
 */
export function changed(photo: PhotoState) {
  changes.get(photo)?.end();
  changes.delete(photo);
}

/** Runs asked of `photo` and not yet ended; none once it closed. */
const runsOf = (photo: PhotoState | null | undefined) =>
  photo && !photo.dropped ? (photo.pending ?? 0) : 0;

/**
 * `work`'s answer, asked again each time it meets a photo between
 * results (`Waiting`) once that photo, or `self`, changed (`changed`):
 * its run ending, a new run, its closing. It waits only while that photo
 * has a run asked for, or `self` (the photo it is asked of: its next run
 * makes its chains anew) has more than `own` (runs of it that are this
 * very work: a run, 1); with none, it asks again once right away (a run
 * makes its chains anew as it starts), then says so (`CHANGED_MEANWHILE`):
 * nothing would change, and it never waits for good. Undefined once
 * `still` says it is wanted no more (its own photo's new run asks again
 * itself).
 */
export async function untilRead<T>(
  work: () => Promise<T>,
  {
    still = () => true,
    self,
    own = 0,
  }: { still?: () => boolean; self?: PhotoState; own?: number } = {},
): Promise<T | undefined> {
  let again = false;
  for (;;) {
    let next: Promise<void>;
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof Waiting)) throw error;
      if (!still()) return undefined;
      const { on } = error;
      if (!runsOf(on) && runsOf(self) <= own) {
        if (again) throw new Error(CHANGED_MEANWHILE);
        again = true;
        continue;
      }
      // Taken as the run is seen going on: it ends (`changed`) after this.
      next = Promise.race(
        [on, self].flatMap((photo) => (photo ? [changeOf(photo)] : [])),
      );
    }
    again = false;
    await next;
    if (!still()) return undefined;
  }
}

/**
 * Thrown by a step that reads another photo whose last run failed, in
 * place of its last result, gone: its run fails with it, keeping nothing,
 * so nothing stays under that photo's last result's name.
 */
export class OtherFailed extends Error {
  /** The first photo of them that failed, and why: what reads a photo reading it says so too, never nested. */
  constructor(readonly failure: Failure) {
    super(`A photo this reads failed: ${failure.why}`);
  }
}

/** Why photo `photoId`'s run failed, as the photos reading it say (`PhotoState.failed`). */
export const failureOf = (error: unknown, photoId: string): Failure =>
  error instanceof OtherFailed
    ? error.failure
    : { photoId, why: message(error) };

/** Whether `error` ends a step keeping nothing, rather than shown as its failure. */
export const keepsNothing = (error: unknown) =>
  error === STALE || error instanceof Waiting || error instanceof OtherFailed;

/** What a step tells as it is computed, and asks (`RenderContext`). */
export type Telling = Pick<RenderContext, 'status' | 'progress' | 'check'>;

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
  status: RenderContext['status'];
  /** How far a long layer is (`RenderContext.progress`); nothing is told when left out. */
  progress?: RenderContext['progress'];
  /**
   * Throws (`STALE`) when the step being computed is no longer wanted
   * (`RenderContext.check`): set for each step as it is computed.
   */
  check?: RenderContext['check'];
  /**
   * Hears each step that couldn't be drawn, and why: what is drawn is
   * without it. A layer a step clips by, or draws again, that fails is the
   * step's own failure.
   */
  failed?: (stepId: string, why: string) => void;
  /** Reports each step computed (or computed again) on the way. */
  report?: (report: StepReport) => void;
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
   * The results of the photos the steps read, as their chains hold them
   * (`chainsOf`, by photo): a photo that shows another result now is not
   * read under them (`Waiting`, `otherPhotoFor`).
   */
  reads?: ReadonlyMap<string, string>;
  /**
   * How a step gets another photo it reads (with `restoring`): as it is
   * shown at full size (`shownPixels`) unless the preview gives its own
   * copies (`previews.ts`'s `shownPreview`).
   */
  shown?: (
    photoId: string,
    through?: ReadonlySet<string>,
  ) => Promise<Surface | null>;
  /**
   * Drawing layers alone on a clear picture (what a mask clips by): the
   * picture their own masks look at, as the layer using them sees it.
   */
  seen?: Picture;
  /**
   * The photo's run the steps are drawn in: its jobs, and the picture under
   * job n at this run's size. A layer a step clips by that lies under the
   * step has its own masks read the picture under it, as in the photo.
   */
  place?: { jobs: StepJob[]; under: (index: number) => Promise<Node> };
};

/** Other photos a step reads: its layers', and those of what it clips by. */
export const jobRefs = (step: StepJob): string[] => [
  ...photoRefs(step.layers),
  ...Object.values(step.clips ?? {})
    .flat()
    .flatMap(jobRefs),
];
