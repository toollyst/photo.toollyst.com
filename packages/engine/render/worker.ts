import { hashString, stableStringify } from '../core/hash';
import { getLayerSpec, type LayerKind } from '../layers';
import type {
  LayerRenderer,
  PdfSettings,
  RenderContext,
} from '../layers/define';
import { layerSchema } from '../layers/define';
import { PAGE_SIZES } from '../layers/pdf/spec';
import { photoRefs } from '../layers/refs';
import { renderers } from '../layers/renderers';
import { normalizeProps, type PropSchema } from '../schema';
import { createCanvas, toBitmap } from './canvas';
import { DEFAULT_OUTPUT, encodeBitmap, thumbnailOf } from './encode';
import { type PdfPlacement, writePdf } from './pdf';
import type {
  DocumentReport,
  StepJob,
  StepReport,
  TileReport,
  WorkerMessage,
  WorkerRequest,
} from './protocol';

/*
 * The render worker. It owns every photo's pixels: the decoded source and the
 * result of each step as an ImageBitmap, so steps chain without re-encoding.
 * A step's cache key covers its layers and everything before it, so a run only
 * recomputes from the first step that actually changed.
 */

const scope = self as unknown as {
  postMessage(message: WorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

/** What `output` layers set; carried from step to step. */
type Settings = Pick<RenderContext, 'output' | 'split' | 'pdf'>;

const NO_SETTINGS: Settings = { output: null, split: null, pdf: null };

type Entry = {
  chain: string;
  bitmap: ImageBitmap;
  settings: Settings;
  report: StepReport;
};

type PhotoState = {
  source: Promise<ImageBitmap>;
  /** The decoded source, once it is ready. */
  ready: ImageBitmap | null;
  sourceType: string;
  revision: number;
  steps: Map<string, Entry>;
  /** The last run's result, for other photos that combine this one. */
  final: { bitmap: ImageBitmap; chain: string } | null;
  /** Runs one at a time, so a newer run never frees pixels an older one is reading. */
  queue: Promise<void>;
};

const photos = new Map<string, PhotoState>();

const message = (error: unknown) =>
  error instanceof Error ? error.message : 'This step failed.';

/** The pixels another photo currently shows: its last result, else its source. */
const photoPixels = (photoId: string): ImageBitmap | null => {
  const photo = photos.get(photoId);
  return photo?.final?.bitmap ?? photo?.ready ?? null;
};

/** Identifies what `photoPixels` returns, so steps that read it rerun when it changes. */
const photoChain = (photoId: string): string => {
  const photo = photos.get(photoId);
  if (photo?.final) return photo.final.chain;
  return photo?.ready ? `source:${photoId}` : `missing:${photoId}`;
};

/** Mixes a pixel layer's result over its input with the layer's opacity and blend mode. */
function blendOver(
  below: ImageBitmap,
  layer: ImageBitmap,
  opacity: number,
  blend: string,
): ImageBitmap {
  if (opacity >= 100 && blend === 'source-over') return layer;
  const [canvas, context] = createCanvas(below.width, below.height);
  context.drawImage(below, 0, 0);
  context.globalAlpha = opacity / 100;
  context.globalCompositeOperation = blend as GlobalCompositeOperation;
  context.drawImage(layer, 0, 0, below.width, below.height);
  layer.close();
  return canvas.transferToImageBitmap();
}

async function computeStep(
  input: ImageBitmap,
  step: StepJob,
  inherited: Settings,
  status: RenderContext['status'],
) {
  const context: RenderContext = { ...inherited, photo: photoPixels, status };
  if (!step.enabled) {
    return { bitmap: input, settings: inherited, passthrough: true };
  }
  let current = input;
  try {
    for (const layer of step.layers) {
      const spec = getLayerSpec(layer.kind);
      if (!spec) throw new Error(`Unknown layer "${layer.kind}".`);
      const render = renderers[
        layer.kind as LayerKind
      ] as LayerRenderer<PropSchema>;
      const props = normalizeProps(layerSchema(spec), layer.props);
      let out = toBitmap(await render(current, props, context));
      if (spec.role === 'pixel' && out !== current) {
        out = blendOver(
          current,
          out,
          Number(props.opacity),
          String(props.blend),
        );
      }
      if (out !== current && current !== input) current.close();
      current = out;
    }
    return {
      bitmap: current,
      settings: {
        output: context.output,
        split: context.split,
        pdf: context.pdf,
      },
      passthrough: current === input,
    };
  } catch (error) {
    if (current !== input) current.close();
    return {
      bitmap: input,
      settings: inherited,
      passthrough: true,
      error: message(error),
    };
  }
}

/** Closes bitmaps that no step, source or last result uses any more. */
function release(photo: PhotoState, source: ImageBitmap, stale: ImageBitmap[]) {
  const live = new Set<ImageBitmap>([source]);
  for (const entry of photo.steps.values()) live.add(entry.bitmap);
  if (photo.final) live.add(photo.final.bitmap);
  for (const bitmap of stale) if (!live.has(bitmap)) bitmap.close();
}

async function thumbnailOfBlob(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  try {
    return await thumbnailOf(bitmap);
  } finally {
    bitmap.close();
  }
}

/** Cuts the result into a grid and encodes every tile, in reading order. */
async function encodeTiles(
  bitmap: ImageBitmap,
  settings: Settings,
  sourceType: string,
): Promise<TileReport[]> {
  const split = settings.split;
  if (!split || split.columns * split.rows <= 1) return [];
  const tiles: TileReport[] = [];
  for (let row = 0; row < split.rows; row++) {
    for (let column = 0; column < split.columns; column++) {
      const x = Math.round((bitmap.width * column) / split.columns);
      const y = Math.round((bitmap.height * row) / split.rows);
      const width =
        Math.round((bitmap.width * (column + 1)) / split.columns) - x;
      const height = Math.round((bitmap.height * (row + 1)) / split.rows) - y;
      const [canvas, context] = createCanvas(width, height);
      context.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
      const tile = canvas.transferToImageBitmap();
      try {
        const encoded = await encodeBitmap(
          tile,
          settings.output ?? DEFAULT_OUTPUT,
          sourceType,
        );
        tiles.push({
          blob: encoded.blob,
          width: encoded.width,
          height: encoded.height,
          thumb: await thumbnailOf(tile),
        });
      } finally {
        tile.close();
      }
    }
  }
  return tiles;
}

const PDF_MARGINS: Record<string, number> = { none: 0, small: 24, large: 54 };
/** "Same as photo" pages are 96 pixels to the inch, as screens show them. */
const PDF_FIT_SCALE = 0.75;
/** The largest page PDF readers accept, in points. */
const PDF_MAX_SIDE = 14400;

/** Fits an image on its page: centered inside the margins, or the page is the image. */
function pdfPlacement(
  width: number,
  height: number,
  pdf: PdfSettings,
): PdfPlacement {
  const paper = PAGE_SIZES[pdf.size];
  if (!paper) {
    const scale = Math.min(
      PDF_FIT_SCALE,
      PDF_MAX_SIDE / Math.max(width, height),
    );
    const [w, h] = [width * scale, height * scale];
    return { pageWidth: w, pageHeight: h, x: 0, y: 0, width: w, height: h };
  }
  const landscape =
    pdf.orientation === 'landscape' ||
    (pdf.orientation === 'auto' && width > height);
  const [pageWidth, pageHeight] = landscape ? [paper[1], paper[0]] : paper;
  const margin = PDF_MARGINS[pdf.margin] ?? 0;
  const scale = Math.min(
    (pageWidth - margin * 2) / width,
    (pageHeight - margin * 2) / height,
  );
  const [w, h] = [width * scale, height * scale];
  return {
    pageWidth,
    pageHeight,
    x: (pageWidth - w) / 2,
    y: (pageHeight - h) / 2,
    width: w,
    height: h,
  };
}

/** This photo's result as page 1, then the other photos the PDF names. */
async function encodeDocument(
  first: ImageBitmap,
  pdf: PdfSettings,
): Promise<DocumentReport> {
  // Copy every page before the first await: another photo's result may be
  // replaced (and closed) after it.
  const sources = [first, ...pdf.photos.map(photoPixels)].filter(
    (bitmap): bitmap is ImageBitmap => bitmap !== null,
  );
  const canvases = sources.map((bitmap) => {
    const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0);
    return canvas;
  });
  const pages = [];
  for (const canvas of canvases) {
    const jpeg = await canvas.convertToBlob({
      type: 'image/jpeg',
      quality: pdf.quality / 100,
    });
    pages.push({
      image: {
        jpeg: new Uint8Array(await jpeg.arrayBuffer()),
        width: canvas.width,
        height: canvas.height,
      },
      place: pdfPlacement(canvas.width, canvas.height, pdf),
    });
  }
  return { blob: writePdf(pages), pages: pages.length };
}

async function run(photoId: string, revision: number, steps: StepJob[]) {
  const photo = photos.get(photoId);
  if (!photo || photo.revision !== revision) return;
  const source = await photo.source;
  const stale: ImageBitmap[] = [];
  const post = (msg: WorkerMessage) => scope.postMessage(msg);
  try {
    let input = source;
    let settings = NO_SETTINGS;
    let chain = 'source';
    for (const step of steps) {
      if (photo.revision !== revision) return;
      const refs = step.enabled ? photoRefs(step.layers) : [];
      // Wait for the other photos' pixels to be decoded before reading them.
      await Promise.all(
        refs.map((id) => photos.get(id)?.source.catch(() => null)),
      );
      if (photo.revision !== revision) return;
      chain = hashString(
        chain + stableStringify(step) + refs.map(photoChain).join(','),
      );
      let entry = photo.steps.get(step.id);
      if (entry?.chain !== chain) {
        const computed = await computeStep(input, step, settings, (text) =>
          post({ type: 'status', photoId, revision, message: text }),
        );
        const next: Entry = {
          chain,
          bitmap: computed.bitmap,
          settings: computed.settings,
          report: {
            stepId: step.id,
            chain,
            width: computed.bitmap.width,
            height: computed.bitmap.height,
            thumb: await thumbnailOf(computed.bitmap),
            passthrough: computed.passthrough,
            error: computed.error,
          },
        };
        if (entry) stale.push(entry.bitmap);
        photo.steps.set(step.id, next);
        entry = next;
      }
      post({ type: 'step', photoId, revision, report: entry.report });
      input = entry.bitmap;
      settings = entry.settings;
    }

    const ids = new Set(steps.map((step) => step.id));
    for (const [id, entry] of photo.steps) {
      if (ids.has(id)) continue;
      stale.push(entry.bitmap);
      photo.steps.delete(id);
    }
    if (photo.revision !== revision) return;
    if (photo.final && photo.final.bitmap !== input) {
      stale.push(photo.final.bitmap);
    }
    photo.final = { bitmap: input, chain };

    if (
      input === source &&
      !settings.output &&
      !settings.split &&
      !settings.pdf
    ) {
      post({
        type: 'output',
        photoId,
        revision,
        report: {
          blob: null,
          width: source.width,
          height: source.height,
          thumb: null,
          tiles: [],
        },
      });
      return;
    }
    const encoded = await encodeBitmap(
      input,
      settings.output ?? DEFAULT_OUTPUT,
      photo.sourceType,
    );
    const document = settings.pdf
      ? await encodeDocument(input, settings.pdf)
      : undefined;
    const tiles = await encodeTiles(input, settings, photo.sourceType);
    post({
      type: 'output',
      photoId,
      revision,
      report: {
        blob: encoded.blob,
        width: encoded.width,
        height: encoded.height,
        thumb: await thumbnailOfBlob(encoded.blob),
        note: encoded.note,
        tiles,
        document,
      },
    });
  } finally {
    release(photo, source, stale);
  }
}

async function frameOf(photoId: string, key: string): Promise<ImageBitmap> {
  const photo = photos.get(photoId);
  if (!photo) throw new Error('This photo is not open.');
  const bitmap =
    key === 'source' ? await photo.source : photo.steps.get(key)?.bitmap;
  if (!bitmap) throw new Error('This step has not been calculated yet.');
  return bitmap;
}

async function reply(id: number, work: () => Promise<unknown>) {
  try {
    const value = await work();
    scope.postMessage(
      { type: 'reply', id, value },
      value instanceof ImageBitmap ? [value] : [],
    );
  } catch (error) {
    scope.postMessage({ type: 'reply', id, error: message(error) });
  }
}

scope.onmessage = ({ data }) => {
  switch (data.type) {
    case 'source': {
      const previous = photos.get(data.photoId);
      if (previous) void drop(previous);
      const state: PhotoState = {
        source: createImageBitmap(data.blob),
        ready: null,
        sourceType: data.blob.type,
        revision: 0,
        steps: new Map(),
        final: null,
        queue: Promise.resolve(),
      };
      state.source.then(
        (bitmap) => {
          state.ready = bitmap;
        },
        () => undefined,
      );
      photos.set(data.photoId, state);
      break;
    }
    case 'run': {
      const photo = photos.get(data.photoId);
      if (!photo) break;
      photo.revision = data.revision;
      const { photoId, revision, steps } = data;
      photo.queue = photo.queue
        .then(() => run(photoId, revision, steps))
        .catch((error) =>
          scope.postMessage({
            type: 'failed',
            photoId,
            revision,
            error: message(error),
          }),
        );
      break;
    }
    case 'frame':
      void reply(data.id, async () =>
        createImageBitmap(await frameOf(data.photoId, data.key)),
      );
      break;
    case 'export':
      void reply(data.id, async () => {
        const photo = photos.get(data.photoId);
        const bitmap = await frameOf(data.photoId, data.key);
        const encoded = await encodeBitmap(
          bitmap,
          { ...DEFAULT_OUTPUT, format: data.format, quality: data.quality },
          photo?.sourceType ?? 'image/png',
        );
        return encoded.blob;
      });
      break;
    case 'drop': {
      const photo = photos.get(data.photoId);
      photos.delete(data.photoId);
      if (photo) void drop(photo);
      break;
    }
  }
};

async function drop(photo: PhotoState) {
  photo.revision = -1;
  await photo.queue;
  const source = await photo.source.catch(() => null);
  for (const entry of photo.steps.values()) {
    if (entry.bitmap !== source) entry.bitmap.close();
  }
  source?.close();
}
