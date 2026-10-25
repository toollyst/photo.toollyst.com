import { inZoneOrder, jobsOf, type PhotoDocument, stepRefs } from '@photo/doc';
import {
  defaultValues,
  type FormValues,
  type MeasuredPixels,
  type MeasurePart,
  materialize,
  type OutputReport,
  renderEngine,
  type StepJob,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { usePhotoStore } from '../model/store';

/** A layer to run, with only the values that differ from its defaults. */
export type LayerRun = { toolId: string; values?: FormValues };

/** One render at a time, so the worker never holds many images' pixels at once. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs `jobs` on `source` under its own id in the worker, apart from any
 * photo the user opened, and gives what `read` reads of it while it is
 * open (the output file, unless told otherwise).
 */
async function report<T = OutputReport | null>(
  key: string,
  source: Blob,
  jobs: StepJob[],
  read?: (id: string) => Promise<T>,
  from?: string,
): Promise<T> {
  const id = `render:${key}`;
  let output: OutputReport | null = null;
  void renderEngine.open(id, source, undefined, from);
  try {
    await renderEngine.run(id, jobs, {
      onStep: () => {},
      onOutput: (report) => {
        output = report;
      },
    });
    if (read) return await read(id);
  } finally {
    // Only what was read is kept; the worker can let go of the pixels.
    renderEngine.close(id);
  }
  return output as T;
}

const fileOf = (made: OutputReport | null, source: Blob) =>
  made?.blob ?? made?.tiles[0]?.blob ?? source;

/** Jobs wait their turn; a failed one does not hold up the next. */
function queued<T>(
  key: string,
  source: Blob,
  jobs: () => StepJob[],
  take: (made: OutputReport | null) => T,
  from?: string,
): Promise<T> {
  const result = queue.then(async () =>
    take(await report(key, source, jobs(), undefined, from)),
  );
  queue = result.catch(() => {});
  return result;
}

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
        id: `render:${key}:${index}`,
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
  from?: string,
): Promise<Blob> =>
  queued(
    key,
    source,
    () => jobsOfSteps(key, steps),
    (made) => fileOf(made, source),
    from,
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
  from?: string,
): Promise<RenderedFile[]> =>
  queued(
    key,
    source,
    () => jobsOfSteps(key, steps),
    (made) => filesOf(made, source),
    from,
  );

/**
 * Runs a whole document (steps with their groups, hidden ones bypassed) on
 * an image, apart from the open photo it belongs to, and returns the saved
 * file: what a proposal would give before anyone accepts it. The photos it
 * shows are brought up to date first: their latest edits, not the picture
 * the worker last had of them.
 */
export async function renderDocument(
  key: string,
  source: Blob,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
): Promise<Blob> {
  for (const id of stepRefs(document.steps)) {
    await usePhotoStore.getState().computePhoto(id);
  }
  return queued(
    key,
    source,
    () => jobsOf(document),
    (made) => fileOf(made, source),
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
): Promise<MeasuredPixels> {
  for (const id of stepRefs(document.steps)) {
    await usePhotoStore.getState().computePhoto(id);
  }
  const result = queue.then(() =>
    report(key, source, jobsOf(document), (id) =>
      renderEngine.measure(id, parts),
    ),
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
): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  measured += 1;
  const file = await renderDocument(`measure:${measured}`, source, document);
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
): Promise<RenderedFile[]> {
  for (const id of stepRefs(document.steps)) {
    await usePhotoStore.getState().computePhoto(id);
  }
  return queued(
    key,
    source,
    () => jobsOf(document),
    (made) => filesOf(made, source),
  );
}
