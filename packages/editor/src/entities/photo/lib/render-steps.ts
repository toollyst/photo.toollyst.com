import { inZoneOrder, jobsOf, type PhotoDocument, stepRefs } from '@photo/doc';
import {
  changedMeanwhile,
  defaultValues,
  type FormValues,
  type MeasuredPixels,
  type MeasurePart,
  materialize,
  type OutputReport,
  renderEngine,
  type StepJob,
  type StepProgress,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { outputIsOf } from '../model/made-from';
import { usePhotoStore } from '../model/store';
import { drawable } from './loops';
import { type NotDrawn, notDrawn, undrawnOf } from './not-drawn';

/** A layer to run, with only the values that differ from its defaults. */
export type LayerRun = { toolId: string; values?: FormValues };

/**
 * What a render tells while it waits on a long layer (denoise): its tiles
 * done of all of them, and what it is doing (English), for an agent's
 * progress.
 */
export type RenderTelling = (
  progress: StepProgress,
  message: string | undefined,
) => void;

/**
 * `work` (a wait on the photo's own run: `computePhoto`), telling `tell`
 * how far the photo's long layer is meanwhile.
 */
export async function followingProgress<T>(
  photoId: string,
  tell: RenderTelling | undefined,
  work: Promise<T>,
): Promise<T> {
  if (!tell) return work;
  const stop = usePhotoStore.subscribe((state, before) => {
    const progress = state.progress[photoId];
    if (progress && progress !== before.progress[photoId]) {
      tell(progress, state.status[photoId]);
    }
  });
  try {
    return await work;
  } finally {
    stop();
  }
}

/** One render at a time, so the worker never holds many images' pixels at once. */
let queue: Promise<unknown> = Promise.resolve();
/** The renders that take long after their pixels are made (an AVIF's encoding), in a line of their own. */
let longQueue: Promise<unknown> = Promise.resolve();

/** What else a render apart is told and tells. */
export type RenderOptions = {
  /** Hears a long layer's progress. */
  tell?: RenderTelling;
  /** Hears which layers the file is made without, when some couldn't be drawn. */
  missing?: (layers: NotDrawn[]) => void;
  /** The open photo whose result `source` is (`renderSteps`). */
  from?: string;
  /** The open photo the document is a version of: its layers that show it back are left out. */
  of?: string;
  /** `source` is an HDR photo's finished file (`isHdrPhoto`): any light past white in it is read. */
  hdr?: boolean;
  /** Gives it up: it rejects with `RenderStopped` at once, and what the worker was making of it ends. */
  signal?: AbortSignal;
};

/** A render given up (`RenderOptions.signal`): nothing came of it. */
export class RenderStopped extends Error {
  constructor() {
    super('This was stopped.');
    this.name = 'RenderStopped';
  }
}

/** `work`, or `RenderStopped` as soon as `signal` fires. */
function untilStopped<T>(
  work: Promise<T>,
  signal: AbortSignal | undefined,
): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(new RenderStopped());
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', stop));
  });
}

/**
 * Runs `jobs` on `source` under its own id in the worker, apart from any
 * photo the user opened, and gives what `read` reads of it while it is
 * open (the output file, unless told otherwise).
 */
async function report<T = OutputReport | null>(
  key: string,
  source: Blob,
  jobs: StepJob[],
  {
    read,
    from,
    of,
    hdr,
    signal,
    tell,
    onFailed,
  }: {
    /** What is read of the run while it is open; the output file when left out. */
    read?: (id: string) => Promise<T>;
    /** The open photo whose result `source` is (`renderSteps`). */
    from?: string;
    /** The open photo the jobs are a version of (`RenderOptions`). */
    of?: string;
    /** `source` is read with its light past white (`RenderOptions`). */
    hdr?: boolean;
    /** Gives it up (`RenderOptions`). */
    signal?: AbortSignal;
    /** Hears a long layer's progress. */
    tell?: RenderTelling;
    /** Hears why steps failed, when some did. */
    onFailed?: (failed: ReadonlyMap<string, string>) => void;
  } = {},
): Promise<T> {
  if (signal?.aborted) throw new RenderStopped();
  // Its own id in the worker, apart from any photo the user opened.
  const id = `render:${key}`;
  let output: OutputReport | null = null;
  const drawn = of ? drawable(of, jobs) : { jobs, failed: [] };
  let failed = new Map<string, string>();
  let said: string | undefined;
  void renderEngine.open(id, source, undefined, from, hdr);
  const once = async () => {
    // Only the file: no preview first, which only a screen shows. Its
    // result stays till it closes, for what is read of it next.
    await renderEngine.run(
      id,
      drawn.jobs,
      {
        onStep: () => {},
        onUndrawn: (steps) => {
          failed = new Map(
            [...drawn.failed, ...steps].map(({ stepId, why }) => [stepId, why]),
          );
        },
        onOutput: (report) => {
          output = report;
        },
        onStatus: (message) => {
          said = message;
        },
        onProgress: (progress) => tell?.(progress, said),
      },
      { preview: false, keep: true },
    );
    if (failed.size) onFailed?.(failed);
    const { unmade } = (output as OutputReport | null) ?? {};
    if (!read && unmade) throw new Error(unmade);
    return read ? await read(id) : (output as T);
  };
  try {
    try {
      return await untilStopped(once(), signal);
    } catch (error) {
      // A photo it reads changed while it was worked out: once more, as
      // the photos show now; a second time, it fails as it says.
      if (!changedMeanwhile(error)) throw error;
      return await untilStopped(once(), signal);
    }
  } finally {
    // Only what was read is kept; the worker can let go of the pixels.
    renderEngine.close(id);
  }
}

const fileOf = (made: OutputReport | null, source: Blob) =>
  made?.blob ?? made?.tiles[0]?.blob ?? source;

/** Jobs wait their turn; a failed one does not hold up the next. */
function queued<T>(
  key: string,
  source: Blob,
  jobs: () => StepJob[],
  take: (made: OutputReport | null) => T,
  options: {
    from?: string;
    of?: string;
    hdr?: boolean;
    signal?: AbortSignal;
    /** Its AVIF takes seconds: other renders don't wait on it. */
    long?: boolean;
    tell?: RenderTelling;
    onFailed?: (failed: ReadonlyMap<string, string>) => void;
  } = {},
): Promise<T> {
  const { long = false } = options;
  const result = (long ? longQueue : queue).then(async () =>
    take(await report(key, source, jobs(), options)),
  );
  const done = result.catch(() => {});
  if (long) longQueue = done;
  else queue = done;
  return untilStopped(result, options.signal);
}

/** The id of a layer run's job, by its place in the run's order. */
const jobId = (key: string, index: number) => `render:${key}:${index}`;

/** The layers run that failed, by their tools' names. */
const runsNotDrawn = (
  key: string,
  steps: LayerRun[],
  failed: ReadonlyMap<string, string>,
): NotDrawn[] =>
  inZoneOrder(steps).flatMap((step, index) => {
    const id = jobId(key, index);
    const why = failed.get(id);
    const layer = getTool(step.toolId)?.name ?? step.toolId;
    return why ? [{ stepId: id, layerId: id, layer, why }] : [];
  });

/** Layers as the worker runs them, each with its layer's defaults. */
function jobsOfSteps(key: string, steps: LayerRun[]): StepJob[] {
  // In the order a photo's steps take: canvas first, export last.
  const ordered = inZoneOrder(steps);
  return ordered.flatMap((step, index) => {
    const tool = getTool(step.toolId);
    if (!tool) return [];
    const values = { ...defaultValues(tool), ...step.values };
    return [
      {
        id: jobId(key, index),
        enabled: true,
        layers: materialize(tool, { toolId: tool.id, values }),
      },
    ];
  });
}

/**
 * Runs layers on an image outside any open photo, e.g. a smaller copy for
 * Export, and returns the saved file. Renders wait their turn. `key` names the
 * run in the worker and must be unique while it runs. `from`: the open
 * photo whose result `source` is, which the layers then run on as the
 * engine has it (floats: nothing its file cut, past white or outside
 * sRGB), with its bits.
 */
export const renderSteps = (
  key: string,
  source: Blob,
  steps: LayerRun[],
  { missing, from, hdr }: Pick<RenderOptions, 'missing' | 'from' | 'hdr'> = {},
): Promise<Blob> =>
  queued(
    key,
    source,
    () => jobsOfSteps(key, steps),
    (made) => fileOf(made, source),
    {
      from,
      hdr,
      onFailed: (failed) => missing?.(runsNotDrawn(key, steps, failed)),
    },
  );

/** One file of a render cut in pieces: an artboard's is named. */
export type RenderedFile = {
  blob: Blob;
  width: number;
  height: number;
  name?: string;
  /**
   * What the file layer said of it, in English: a size limit that shrank
   * the picture or wasn't reached. The caller tells the person and agent.
   */
  note?: string;
};

/** Every file a render made: each artboard's (or split tile's) on its own, or the one file. */
const filesOf = (made: OutputReport | null, source: Blob): RenderedFile[] => {
  const note = made?.note ? { note: made.note } : {};
  return made?.tiles.length
    ? made.tiles.map(({ blob, width, height, name }) => ({
        blob,
        width,
        height,
        ...(name ? { name } : {}),
        ...note,
      }))
    : [
        {
          blob: fileOf(made, source),
          width: made?.width ?? 0,
          height: made?.height ?? 0,
          ...note,
        },
      ];
};

/**
 * Runs layers as `renderSteps` does and returns every file they make:
 * each artboard's (or split tile's) on its own, or the one file, with
 * what the file layer said of it (`note`), never dropped.
 */
export const renderStepsFiles = (
  key: string,
  source: Blob,
  steps: LayerRun[],
  {
    missing,
    from,
    signal,
    tell,
  }: Pick<RenderOptions, 'missing' | 'from' | 'signal' | 'tell'> = {},
): Promise<RenderedFile[]> =>
  queued(
    key,
    source,
    () => jobsOfSteps(key, steps),
    (made) => filesOf(made, source),
    {
      from,
      signal,
      tell,
      long: steps.some(({ values }) => values?.format === 'image/avif'),
      onFailed: (failed) => missing?.(runsNotDrawn(key, steps, failed)),
    },
  );

/** Whether `document` is the open photo's own, as it is now (no proposal). */
const isOwn = (
  photoId: string,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
) => {
  const photo = usePhotoStore.getState().photos[photoId];
  return (
    !!photo &&
    photo.steps === document.steps &&
    photo.groups === document.groups
  );
};

/**
 * The open photo's file as its run made it, when that is `document`'s:
 * the photo's own document as it is now, and the output its run last
 * made from exactly that (full size, as runs encode it), and from the
 * photos its layers read as they show now. Null otherwise: a proposal, a
 * photo changed meanwhile, a run that failed or was replaced, or one not
 * done yet, whose output is an earlier document's; or a photo it reads
 * changed since, or still computing.
 */
export function ownOutputFile(
  photoId: string,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
): Blob | null {
  if (!isOwn(photoId, document) || !outputIsOf(photoId, document)) return null;
  const { photos, results, computing } = usePhotoStore.getState();
  // A photo it reads computing is about to show something else.
  if ([photoId, ...stepRefs(document.steps)].some((id) => computing[id])) {
    return null;
  }
  const made = results[photoId];
  // No file could be made of it: rendered apart, it says why.
  if (made?.unmade) return null;
  // `null` output: the steps change nothing, so the file is the source.
  if (made?.output === undefined) return null;
  return (
    made.output?.blob ??
    made.tiles?.[0]?.blob ??
    photos[photoId]?.source.blob ??
    null
  );
}

/**
 * The open photo's own file once its run is done (`computePhoto`): what
 * the photo's steps already computed, cached, with a long layer still at
 * work waited on as it goes. Null when it is not `document`'s
 * (`ownOutputFile`): the document is then rendered apart.
 */
async function ownFile(
  photoId: string,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  tell: RenderTelling | undefined,
): Promise<Blob | null> {
  if (!isOwn(photoId, document)) return null;
  await followingProgress(
    photoId,
    tell,
    usePhotoStore.getState().computePhoto(photoId),
  );
  return ownOutputFile(photoId, document);
}

/** Tells `missing` of layers, when there are any. */
const tellMissing = (missing: RenderOptions['missing'], layers: NotDrawn[]) => {
  if (layers.length) missing?.(layers);
};

/**
 * Runs a whole document (steps with their groups, hidden ones bypassed) on
 * an image, apart from the open photo it belongs to, and returns the saved
 * file: what a proposal would give before anyone accepts it. The photos it
 * shows are brought up to date first: their latest edits, not the picture
 * the worker last had of them. With `photoId`, the photo's own document
 * is not run again: the photo's file is, once its run is done (a long
 * layer is not computed twice). `tell` hears a long layer's progress,
 * `missing` the layers that couldn't be drawn, those of the photos it
 * shows included.
 */
export async function renderDocument(
  key: string,
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  {
    photoId,
    of = photoId,
    tell,
    missing,
  }: RenderOptions & { photoId?: string } = {},
): Promise<Blob> {
  for (const id of stepRefs(document.steps)) {
    await usePhotoStore.getState().computePhoto(id);
  }
  const own = photoId ? await ownFile(photoId, document, tell) : null;
  if (own) {
    tellMissing(missing, photoId ? notDrawn(photoId) : []);
    return own;
  }
  tellMissing(missing, notDrawn(stepRefs(document.steps)));
  return queued(
    key,
    source,
    () => jobsOf(document),
    (made) => fileOf(made, source),
    {
      of,
      tell,
      onFailed: (failed) =>
        missing?.(undrawnOf(document, (id) => failed.get(id))),
    },
  );
}

/**
 * A whole document rendered as `renderDocument` does, measured by the
 * render worker (`renderEngine.measure`): each part asked as floats, its
 * values past white and outside sRGB as the engine has them, and the
 * size of the whole picture. For an agent's `sample` and `check`.
 */
export async function measureDocument(
  key: string,
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  parts: MeasurePart[],
  { of, tell }: Pick<RenderOptions, 'of' | 'tell'> = {},
): Promise<MeasuredPixels> {
  for (const id of stepRefs(document.steps)) {
    await usePhotoStore.getState().computePhoto(id);
  }
  const result = queue.then(() =>
    report(key, source, jobsOf(document), {
      read: (id) => renderEngine.measure(id, parts),
      of,
      tell,
    }),
  );
  queue = result.catch(() => {});
  return result;
}

let measured = 0;

/**
 * A document rendered as `renderDocument` does, as a small copy's RGBA
 * bytes (`longestSide` on its long side, scaled down smoothly): what is
 * measured is the same whether the photo shows a preview or its full size.
 */
export async function documentPixels(
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  longestSide: number,
  /** The open photo it is a version of (`RenderOptions`). */
  of?: string,
): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  measured += 1;
  const file = await renderDocument(`measure:${measured}`, source, document, {
    of,
  });
  const full = await createImageBitmap(file);
  const scale = Math.min(1, longestSide / Math.max(full.width, full.height));
  const width = Math.max(1, Math.round(full.width * scale));
  const height = Math.max(1, Math.round(full.height * scale));
  const small = await createImageBitmap(full, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: 'medium',
  });
  full.close();
  try {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No 2D canvas to measure the photo on.');
    context.drawImage(small, 0, 0);
    return {
      width,
      height,
      data: context.getImageData(0, 0, width, height).data,
    };
  } finally {
    small.close();
  }
}

/**
 * Runs a whole document as `renderDocument` does and returns every file
 * it makes, as `renderStepsFiles` does.
 */
export async function renderDocumentFiles(
  key: string,
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  { missing, of }: Pick<RenderOptions, 'missing' | 'of'> = {},
): Promise<RenderedFile[]> {
  for (const id of stepRefs(document.steps)) {
    await usePhotoStore.getState().computePhoto(id);
  }
  tellMissing(missing, notDrawn(stepRefs(document.steps)));
  return queued(
    key,
    source,
    () => jobsOf(document),
    (made) => filesOf(made, source),
    {
      of,
      onFailed: (failed) =>
        missing?.(undrawnOf(document, (id) => failed.get(id))),
    },
  );
}
