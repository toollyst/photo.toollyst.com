import { inZoneOrder, jobsOf, type PhotoDocument, stepRefs } from '@photo/doc';
import {
  type DrawnOn,
  defaultValues,
  type FormValues,
  type KnownAnswers,
  materialize,
  type OutputReport,
  renderEngine,
  type StepJob,
  type StepProgress,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { answersKnown } from '../model/answers';
import { outputIsOf } from '../model/made-from';
import { usePhotoStore } from '../model/store';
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

/** What else a render apart is told and tells. */
type RenderOptions = {
  /** Hears a long layer's progress. */
  tell?: RenderTelling;
  /** Hears which layers the file is made without, when some couldn't be drawn. */
  missing?: (layers: NotDrawn[]) => void;
};

/** What a render made: its file (null when nothing changed), and why each step that failed did. */
type Rendered = { output: OutputReport | null; failed: Map<string, string> };

async function report(
  key: string,
  source: Blob,
  jobs: StepJob[],
  tell?: RenderTelling,
  known?: KnownAnswers,
  pieces?: boolean,
  /** Asks the worker of what it drew, before it lets go of it. */
  ask?: (id: string) => Promise<void>,
): Promise<Rendered> {
  // Its own id in the worker, apart from any photo the user opened.
  const id = `render:${key}`;
  void renderEngine.open(id, source);
  try {
    const made = await runFile(id, jobs, tell, known, pieces);
    await ask?.(id);
    return made;
  } finally {
    // Only the encoded file is kept; the worker can let go of the pixels.
    renderEngine.close(id);
  }
}

/** Runs jobs on what is open under `id`, for the file alone: no preview first, which only a screen shows. */
async function runFile(
  id: string,
  jobs: StepJob[],
  tell?: RenderTelling,
  known?: KnownAnswers,
  /** Only the files it is cut in are wanted. */
  pieces?: boolean,
): Promise<Rendered> {
  let output: OutputReport | null = null;
  let failed = new Map<string, string>();
  let said: string | undefined;
  await renderEngine.run(
    id,
    jobs,
    {
      onStep: () => {},
      onUndrawn: (steps) => {
        failed = new Map(steps.map(({ stepId, why }) => [stepId, why]));
      },
      onOutput: (report) => {
        output = report;
      },
      onStatus: (message) => {
        said = message;
      },
      onProgress: (progress) => tell?.(progress, said),
    },
    { preview: false, known, pieces },
  );
  return { output, failed };
}

/** The files layers make of what is open under `id`. Throws when one of them couldn't be drawn. */
export async function runLayers(
  id: string,
  source: Blob,
  steps: LayerRun[],
): Promise<RenderedFile[]> {
  const { output, failed } = await runFile(id, jobsOfSteps(id, steps));
  const [why] = failed.values();
  if (why) throw new Error(why);
  return filesOf(output, source);
}

/** Waits its turn with every other render: the worker never holds many images' pixels at once. */
export function takeTurn<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

/** What a run made as one file: the source itself when nothing changed it. */
export const fileOf = (made: OutputReport | null, source: Blob) =>
  made?.blob ?? made?.tiles[0]?.blob ?? source;

/** Jobs wait their turn; a failed one does not hold up the next. */
function queued<T>(
  key: string,
  source: Blob,
  jobs: () => StepJob[],
  take: (made: OutputReport | null) => T,
  tell?: RenderTelling,
  /** Hears why steps failed, when some did. */
  onFailed?: (failed: ReadonlyMap<string, string>) => void,
  /** What models answered for the steps before. */
  known?: () => KnownAnswers | undefined,
  pieces?: boolean,
  ask?: (id: string) => Promise<void>,
): Promise<T> {
  return takeTurn(async () => {
    const { output, failed } = await report(
      key,
      source,
      jobs(),
      tell,
      known?.(),
      pieces,
      ask,
    );
    if (failed.size) onFailed?.(failed);
    return take(output);
  });
}

/** The id of a layer run's job, by its place in the run's order. */
const jobId = (key: string, index: number) => `render:${key}:${index}`;

/** The layers run that failed, by their tools' names. */
export const runsNotDrawn = (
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
export function jobsOfSteps(key: string, steps: LayerRun[]): StepJob[] {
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
 * run in the worker and must be unique while it runs.
 */
export const renderSteps = (
  key: string,
  source: Blob,
  steps: LayerRun[],
  { missing }: Pick<RenderOptions, 'missing'> = {},
): Promise<Blob> =>
  queued(
    key,
    source,
    () => jobsOfSteps(key, steps),
    (made) => fileOf(made, source),
    undefined,
    (failed) => missing?.(runsNotDrawn(key, steps, failed)),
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
  { missing }: Pick<RenderOptions, 'missing'> = {},
): Promise<RenderedFile[]> =>
  queued(
    key,
    source,
    () => jobsOfSteps(key, steps),
    (made) => filesOf(made, source),
    undefined,
    (failed) => missing?.(runsNotDrawn(key, steps, failed)),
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
 * layer is not computed twice); and what models answered for the photo's
 * layers holds for another version of it too (`source` must be the
 * photo's). `tell` hears a long layer's progress,
 * `missing` the layers that couldn't be drawn, those of the photos it
 * shows included.
 */
export async function renderDocument(
  key: string,
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  { photoId, tell, missing }: RenderOptions & { photoId?: string } = {},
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
    tell,
    (failed) => missing?.(undrawnOf(document, (id) => failed.get(id))),
    () => (photoId ? answersKnown(photoId, document) : undefined),
  );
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
  /** The open photo it is a version of, `source` its own (`renderDocument`). */
  photoId?: string,
): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  measured += 1;
  const file = await renderDocument(`measure:${measured}`, source, document, {
    photoId,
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
  {
    photoId,
    missing,
  }: Pick<RenderOptions, 'missing'> & { photoId?: string } = {},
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
    undefined,
    (failed) => missing?.(undrawnOf(document, (id) => failed.get(id))),
    () => (photoId ? answersKnown(photoId, document) : undefined),
  );
}

/**
 * A document cut in the boxes its artboards say (doc's `sliceRender`), a
 * file each, the whole never saved. With `photoId`, `source` is that open
 * photo's own.
 */
export const renderPieces = (
  key: string,
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  options: Pick<RenderOptions, 'missing'> & { photoId?: string },
): Promise<RenderedFile[]> => ofPieces(key, source, document, options);

/** As `renderPieces`, and with `ask` what the worker says of the picture (its box, its SVG) while it has it. */
export async function ofPieces(
  key: string,
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  { photoId, missing }: Pick<RenderOptions, 'missing'> & { photoId?: string },
  ask?: (id: string) => Promise<void>,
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
    undefined,
    (failed) => missing?.(undrawnOf(document, (id) => failed.get(id))),
    () => (photoId ? answersKnown(photoId, document) : undefined),
    true,
    ask,
  );
}

/** Where a document draws something on a clear `source`: the box round it, null where nothing is. */
export async function drawnBoxOf(
  key: string,
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  options: Pick<RenderOptions, 'missing'> = {},
): Promise<DrawnOn['box']> {
  const found: DrawnOn['box'][] = [];
  const last = document.steps.at(-1)?.id ?? 'source';
  await ofPieces(key, source, document, options, async (id) => {
    found.push((await renderEngine.drawn(id, last)).box);
  });
  return found[0] ?? null;
}

/** The same boxes as `renderPieces`, an SVG file each: vectors where they can be. */
export async function renderSvgPieces(
  key: string,
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  options: Pick<RenderOptions, 'missing'> & { photoId?: string },
): Promise<Blob[]> {
  let pages: Blob[] = [];
  await ofPieces(key, source, document, options, async (id) => {
    pages = (await renderEngine.svg(id)).map(({ blob }) => blob);
  });
  return pages;
}
