import { hashString, stableStringify } from '../core/hash';
import type { Size } from '../core/types';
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
import {
  createCanvas,
  fitScale,
  scaledCopy,
  setCanvasLimit,
  toBitmap,
} from './canvas';
import { DEFAULT_OUTPUT, encodeBitmap, thumbnailOf } from './encode';
import { type PdfPlacement, writePdf } from './pdf';
import type {
  DocumentReport,
  OutputReport,
  SourceInfo,
  StepJob,
  StepReport,
  TileReport,
  WorkerMessage,
  WorkerRequest,
} from './protocol';

/*
 * The render worker. It owns every photo's pixels: the decoded source and the
 * result of each step as an ImageBitmap, so steps chain without re-encoding.
 * A step's cache key (its chain) covers its layers and everything before it,
 * so a run only recomputes from the first step that actually changed.
 *
 * Pixels are a cache, not the truth: the source file and the steps are. When
 * the pixels kept pass the memory budget, the least recently used are let go
 * and computed again if they are needed. Bitmaps are only ever closed from a
 * task of their own (see `scheduleSweep`), and work that awaits while reading
 * one pins it, so nothing is closed while it is being read.
 */

const scope = self as unknown as {
  postMessage(message: WorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

/** What `output` layers set; carried from step to step. */
type Settings = Pick<RenderContext, 'output' | 'split' | 'pdf'>;

const NO_SETTINGS: Settings = { output: null, split: null, pdf: null };

/** Pixels after a step, and the output settings so far. */
type Node = { bitmap: ImageBitmap; settings: Settings };

type Entry = {
  chain: string;
  /** `null` once let go to save memory; computed again when needed. */
  bitmap: ImageBitmap | null;
  settings: Settings;
  report: StepReport;
  used: number;
};

type PhotoState = {
  blob: Blob;
  sourceType: string;
  /** Set when the file was scaled down to fit this device. */
  original?: Size;
  /** The decoded source; `null` until decoded or once let go. */
  source: ImageBitmap | null;
  decoding: Promise<ImageBitmap> | null;
  revision: number;
  /** The last run's steps and their chains, to compute let-go pixels again. */
  jobs: StepJob[];
  chains: string[];
  steps: Map<string, Entry>;
  /** Steps being computed, by chain, so a run and a frame never compute one twice. */
  computing: Map<string, Promise<Node>>;
  /** The last run's result, for other photos that combine this one. */
  final: { chain: string; bitmap: ImageBitmap | null } | null;
  /** The last encoded output, reused while the result doesn't change. */
  output: { chain: string; report: OutputReport } | null;
  /** Runs one at a time, in order. */
  queue: Promise<void>;
  used: number;
  dropped: boolean;
};

const photos = new Map<string, PhotoState>();

/** Pixel bytes to keep; the client sets it from the device's memory. */
let memoryBudget = 1024 * 1024 * 1024;

let clock = 0;
const tick = () => ++clock;

/** Thrown to stop work a newer run replaced. Never reported. */
const STALE = new Error('stale');

const message = (error: unknown) =>
  error instanceof Error ? error.message : 'This step failed.';

/* ---------- pins and sweeping ---------- */

/** Bitmaps being read by work that awaits, with how many readers each has. */
const pins = new Map<ImageBitmap, number>();
/** Bitmaps no photo may hold any more, closed on the next sweep. */
const retired = new Set<ImageBitmap>();

function pin(bitmaps: (ImageBitmap | null | undefined)[]) {
  for (const bitmap of bitmaps) {
    if (bitmap) pins.set(bitmap, (pins.get(bitmap) ?? 0) + 1);
  }
}

function unpin(bitmaps: (ImageBitmap | null | undefined)[]) {
  for (const bitmap of bitmaps) {
    if (!bitmap) continue;
    const count = (pins.get(bitmap) ?? 1) - 1;
    if (count > 0) pins.set(bitmap, count);
    else pins.delete(bitmap);
  }
  scheduleSweep();
}

/** Keeps bitmaps open while `work` reads them across awaits. */
async function reading<T>(
  bitmaps: (ImageBitmap | null | undefined)[],
  work: () => Promise<T>,
): Promise<T> {
  pin(bitmaps);
  try {
    return await work();
  } finally {
    unpin(bitmaps);
  }
}

function retire(bitmaps: (ImageBitmap | null | undefined)[]) {
  for (const bitmap of bitmaps) if (bitmap) retired.add(bitmap);
  scheduleSweep();
}

/** Every bitmap a photo holds. Passed-through steps share their input's. */
function held(photo: PhotoState): Set<ImageBitmap> {
  const out = new Set<ImageBitmap>();
  if (photo.source) out.add(photo.source);
  for (const entry of photo.steps.values()) {
    if (entry.bitmap) out.add(entry.bitmap);
  }
  if (photo.final?.bitmap) out.add(photo.final.bitmap);
  return out;
}

const bytesOf = (bitmaps: Iterable<ImageBitmap>) => {
  let total = 0;
  for (const bitmap of bitmaps) total += bitmap.width * bitmap.height * 4;
  return total;
};

let sweepScheduled = false;

/*
 * Closing happens in a task of its own. Work hands a bitmap from one await to
 * the next within microtasks, and pins it before any real wait, so a sweep
 * never runs between getting a bitmap and pinning it.
 */
function scheduleSweep() {
  if (sweepScheduled) return;
  sweepScheduled = true;
  setTimeout(sweep, 0);
}

function sweep() {
  sweepScheduled = false;
  trim();
  const live = new Set<ImageBitmap>();
  for (const photo of photos.values()) {
    for (const bitmap of held(photo)) live.add(bitmap);
  }
  for (const bitmap of retired) {
    if (live.has(bitmap) || pins.has(bitmap)) continue;
    bitmap.close();
    retired.delete(bitmap);
  }
}

/** Photos other photos read (collage, PDF pages) and photos that read others. */
function linked(): Set<PhotoState> {
  const out = new Set<PhotoState>();
  for (const photo of photos.values()) {
    for (const job of photo.jobs) {
      if (!job.enabled) continue;
      const refs = photoRefs(job.layers);
      if (!refs.length) continue;
      out.add(photo);
      for (const id of refs) {
        const ref = photos.get(id);
        if (ref) out.add(ref);
      }
    }
  }
  return out;
}

/**
 * Lets go of pixels until the budget holds: first whole photos, least
 * recently used first, then in-between steps. The newest photo's source and
 * result stay, and so does every result another photo reads.
 */
function trim() {
  const all = [...photos.values()];
  let total = bytesOf(new Set(all.flatMap((photo) => [...held(photo)])));
  if (total <= memoryBudget) return;
  const byAge = all.sort((a, b) => a.used - b.used);
  const newest = byAge.at(-1);
  const keep = linked();
  for (const photo of byAge) {
    if (total <= memoryBudget) return;
    if (photo === newest || keep.has(photo)) continue;
    const bitmaps = held(photo);
    if (!bitmaps.size) continue;
    total -= bytesOf(bitmaps);
    photo.source = null;
    for (const entry of photo.steps.values()) entry.bitmap = null;
    if (photo.final) photo.final.bitmap = null;
    retire([...bitmaps]);
  }
  const entries = byAge
    .flatMap((photo) =>
      [...photo.steps.values()].map((entry) => ({ photo, entry })),
    )
    .sort((a, b) => a.entry.used - b.entry.used);
  for (const { photo, entry } of entries) {
    if (total <= memoryBudget) return;
    const bitmap = entry.bitmap;
    if (!bitmap) continue;
    entry.bitmap = null;
    // Shared with the source, the result or another step: nothing to gain.
    if (held(photo).has(bitmap)) {
      entry.bitmap = bitmap;
      continue;
    }
    total -= bytesOf([bitmap]);
    retire([bitmap]);
  }
}

/* ---------- sources ---------- */

async function decode(photo: PhotoState): Promise<ImageBitmap> {
  const full = await createImageBitmap(photo.blob);
  const scale = fitScale(full.width, full.height);
  if (scale >= 1) return full;
  photo.original = { width: full.width, height: full.height };
  try {
    return scaledCopy(
      full,
      Math.max(1, Math.floor(full.width * scale)),
      Math.max(1, Math.floor(full.height * scale)),
    );
  } finally {
    full.close();
  }
}

/** The decoded source, decoding it again if it was let go. */
function sourceOf(photo: PhotoState): Promise<ImageBitmap> {
  if (photo.source) return Promise.resolve(photo.source);
  photo.decoding ??= decode(photo).then(
    (bitmap) => {
      photo.decoding = null;
      if (photo.dropped) {
        bitmap.close();
        throw new Error('This photo is not open.');
      }
      photo.source = bitmap;
      return bitmap;
    },
    (error: unknown) => {
      photo.decoding = null;
      throw error;
    },
  );
  return photo.decoding;
}

/** Starts decoding the file, and resolves with the size and thumbnail the main thread shows. */
function openPhoto(photoId: string, blob: Blob): Promise<SourceInfo> {
  const previous = photos.get(photoId);
  if (previous) drop(previous);
  const photo: PhotoState = {
    blob,
    sourceType: blob.type,
    source: null,
    decoding: null,
    revision: 0,
    jobs: [],
    chains: [],
    steps: new Map(),
    computing: new Map(),
    final: null,
    output: null,
    queue: Promise.resolve(),
    used: tick(),
    dropped: false,
  };
  photos.set(photoId, photo);
  return sourceOf(photo).then(async (bitmap) =>
    reading([bitmap], async () => {
      const file = photo.original ? await shrunkFile(bitmap, blob.type) : null;
      if (file && !photo.dropped) {
        photo.blob = file;
        photo.sourceType = file.type;
      }
      return {
        width: bitmap.width,
        height: bitmap.height,
        thumb: await thumbnailOf(bitmap),
        original: photo.original,
        file: file ?? undefined,
      };
    }),
  );
}

/**
 * A photo too large for this device becomes a file of the size it is edited
 * at, as photo apps do on phones: its output, history and later decodes all
 * match what the page shows, and the original is never decoded again.
 */
function shrunkFile(bitmap: ImageBitmap, type: string): Promise<Blob> {
  const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
  context.drawImage(bitmap, 0, 0);
  const lossless = type === 'image/png' || type === 'image/webp';
  return canvas.convertToBlob({
    type: lossless ? type : 'image/jpeg',
    quality: 0.92,
  });
}

function drop(photo: PhotoState) {
  photo.dropped = true;
  photo.revision = -1;
  const bitmaps = held(photo);
  photo.source = null;
  photo.steps.clear();
  photo.final = null;
  retire([...bitmaps]);
}

/* ---------- steps ---------- */

/** What another photo shows: its last result, else its source. May be `null` if let go. */
const photoPixels = (photoId: string): ImageBitmap | null => {
  const photo = photos.get(photoId);
  return photo?.final?.bitmap ?? photo?.source ?? null;
};

/** Identifies what `photoPixels` returns, so steps that read it rerun when it changes. */
const photoChain = (photoId: string): string => {
  const photo = photos.get(photoId);
  if (!photo) return `missing:${photoId}`;
  return photo.final?.chain ?? `source:${photoId}`;
};

/** Another photo's pixels, computed again if they were let go. `null` if it can't be. */
async function shownPixels(photoId: string): Promise<ImageBitmap | null> {
  const photo = photos.get(photoId);
  if (!photo) return null;
  try {
    const final = photo.final;
    if (!final) return await sourceOf(photo);
    if (final.bitmap) return final.bitmap;
    const index = photo.chains.lastIndexOf(final.chain);
    if (index < 0) return await sourceOf(photo);
    const node = await pixelsAt(photo, index, {
      live: () => !photo.dropped,
      status: () => {},
      // A photo read by another is never computed back through a third.
      restoring: true,
    });
    if (photo.final === final) final.bitmap = node.bitmap;
    return node.bitmap;
  } catch {
    return null;
  }
}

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
  others: Map<string, ImageBitmap | null>,
) {
  const context: RenderContext = {
    ...inherited,
    photo: (id) => (others.has(id) ? (others.get(id) ?? null) : null),
    status,
  };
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

/** Chains of every step: each covers the step, the ones before it, and the photos it reads. */
function chainsOf(steps: StepJob[]): string[] {
  let chain = 'source';
  return steps.map((step) => {
    const refs = step.enabled ? photoRefs(step.layers) : [];
    chain = hashString(
      chain + stableStringify(step) + refs.map(photoChain).join(','),
    );
    return chain;
  });
}

type Work = {
  /** False once the work was replaced; it then stops at the next await. */
  live: () => boolean;
  status: RenderContext['status'];
  /** Reports each step computed (or computed again) on the way. */
  report?: (report: StepReport) => void;
  /** Computing let-go pixels for another photo: read linked photos as they are. */
  restoring?: boolean;
};

/**
 * The pixels after step `index` (−1 is the source) of the photo's last run,
 * computed from the closest step still kept. Steps already computed for this
 * chain keep their report; only the pixels come back.
 */
function pixelsAt(photo: PhotoState, index: number, work: Work): Promise<Node> {
  if (index < 0) {
    return sourceOf(photo).then((bitmap) => ({
      bitmap,
      settings: NO_SETTINGS,
    }));
  }
  const step = photo.jobs[index];
  const chain = photo.chains[index];
  const entry = photo.steps.get(step.id);
  if (entry?.chain === chain && entry.bitmap) {
    entry.used = tick();
    return Promise.resolve({ bitmap: entry.bitmap, settings: entry.settings });
  }
  let job = photo.computing.get(chain);
  if (!job) {
    const started = computeAt(photo, index, step, chain, work);
    const forget = () => {
      if (photo.computing.get(chain) === started) {
        photo.computing.delete(chain);
      }
    };
    started.then(forget, forget);
    photo.computing.set(chain, started);
    job = started;
  }
  // Whoever started the computation, this work reports the step.
  return job.then((node) => {
    const done = photo.steps.get(step.id);
    if (work.report && done?.chain === chain && work.live()) {
      work.report(done.report);
    }
    return node;
  });
}

async function computeAt(
  photo: PhotoState,
  index: number,
  step: StepJob,
  chain: string,
  work: Work,
): Promise<Node> {
  const input = await pixelsAt(photo, index - 1, work);
  return reading([input.bitmap], async () => {
    if (!work.live()) throw STALE;
    const refs = step.enabled ? photoRefs(step.layers) : [];
    const others = new Map<string, ImageBitmap | null>();
    let computed: Awaited<ReturnType<typeof computeStep>>;
    try {
      for (const id of refs) {
        const pixels = work.restoring ? photoPixels(id) : await shownPixels(id);
        pin([pixels]);
        others.set(id, pixels);
      }
      computed = await computeStep(
        input.bitmap,
        step,
        input.settings,
        work.status,
        others,
      );
    } finally {
      unpin([...others.values()]);
    }
    const bitmap = computed.bitmap;
    // Kept even if this run was replaced: the next run may reach the same
    // chain. Only pixels that belong to no step any more are thrown away.
    const belongs = () => photo.chains[index] === chain && !photo.dropped;
    const discard = () => {
      if (bitmap !== input.bitmap) bitmap.close();
      return STALE;
    };
    if (!belongs()) throw discard();
    const previous = photo.steps.get(step.id);
    const kept = previous?.chain === chain ? previous : null;
    const report: StepReport = kept?.report ?? {
      stepId: step.id,
      chain,
      width: bitmap.width,
      height: bitmap.height,
      thumb: await thumbnailOf(bitmap),
      passthrough: computed.passthrough,
      error: computed.error,
    };
    if (!belongs()) throw discard();
    const next: Entry = {
      chain,
      bitmap,
      settings: computed.settings,
      report,
      used: tick(),
    };
    if (previous?.bitmap) retire([previous.bitmap]);
    photo.steps.set(step.id, next);
    // Keep memory in check between the steps of a long run.
    scheduleSweep();
    if (!work.live()) throw STALE;
    return { bitmap, settings: computed.settings };
  });
}

/** Cuts the result into a grid and encodes every tile, in reading order. */
async function encodeTiles(
  bitmap: ImageBitmap,
  settings: Settings,
  sourceType: string,
  live: () => boolean,
): Promise<TileReport[]> {
  const split = settings.split;
  if (!split || split.columns * split.rows <= 1) return [];
  const tiles: TileReport[] = [];
  for (let row = 0; row < split.rows; row++) {
    for (let column = 0; column < split.columns; column++) {
      if (!live()) throw STALE;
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

/** This photo's result as page 1, then the other photos the PDF names, one page at a time. */
async function encodeDocument(
  first: ImageBitmap,
  pdf: PdfSettings,
  live: () => boolean,
): Promise<DocumentReport> {
  const pages = [];
  for (const [index, id] of ['', ...pdf.photos].entries()) {
    const bitmap = index === 0 ? first : await shownPixels(id);
    if (!bitmap) continue;
    const page = await reading([bitmap], async () => {
      if (!live()) throw STALE;
      const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0);
      const jpeg = await canvas.convertToBlob({
        type: 'image/jpeg',
        quality: pdf.quality / 100,
      });
      return {
        image: {
          jpeg: new Uint8Array(await jpeg.arrayBuffer()),
          width: canvas.width,
          height: canvas.height,
        },
        place: pdfPlacement(canvas.width, canvas.height, pdf),
      };
    });
    pages.push(page);
  }
  return { blob: writePdf(pages), pages: pages.length };
}

async function encodeOutput(
  photo: PhotoState,
  node: Node,
  live: () => boolean,
): Promise<OutputReport> {
  const { bitmap, settings } = node;
  if (
    bitmap === photo.source &&
    !settings.output &&
    !settings.split &&
    !settings.pdf
  ) {
    return {
      blob: null,
      width: bitmap.width,
      height: bitmap.height,
      thumb: null,
      tiles: [],
    };
  }
  const output = settings.output ?? DEFAULT_OUTPUT;
  const encoded = await encodeBitmap(bitmap, output, photo.sourceType);
  if (!live()) throw STALE;
  const document = settings.pdf
    ? await encodeDocument(bitmap, settings.pdf, live)
    : undefined;
  if (!live()) throw STALE;
  const tiles = await encodeTiles(bitmap, settings, photo.sourceType, live);
  return {
    blob: encoded.blob,
    width: encoded.width,
    height: encoded.height,
    thumb: await thumbnailOf(
      bitmap,
      encoded.blob.type === 'image/jpeg' ? output.matte : undefined,
    ),
    note: encoded.note,
    tiles,
    document,
  };
}

async function run(
  photoId: string,
  photo: PhotoState,
  revision: number,
  steps: StepJob[],
) {
  const live = () => photo.revision === revision && !photo.dropped;
  if (!live()) return;
  const post = (msg: WorkerMessage) => scope.postMessage(msg);
  photo.used = tick();

  const chains = chainsOf(steps);
  photo.jobs = steps;
  photo.chains = chains;
  const ids = new Set(steps.map((step) => step.id));
  for (const [id, entry] of photo.steps) {
    if (ids.has(id)) continue;
    photo.steps.delete(id);
    retire([entry.bitmap]);
  }
  // Steps that didn't change report right away; the rest as they finish.
  steps.forEach((step, index) => {
    const entry = photo.steps.get(step.id);
    if (entry?.chain === chains[index]) {
      post({ type: 'step', photoId, revision, report: entry.report });
    }
  });

  const chain = chains.at(-1) ?? 'source';
  const cached = photo.output?.chain === chain ? photo.output.report : null;
  const node = cached
    ? null
    : await pixelsAt(photo, steps.length - 1, {
        live,
        status: (text) =>
          post({ type: 'status', photoId, revision, message: text }),
        report: (report) => post({ type: 'step', photoId, revision, report }),
      });
  if (!live()) return;
  if (node) {
    if (photo.final?.bitmap !== node.bitmap) retire([photo.final?.bitmap]);
    photo.final = { chain, bitmap: node.bitmap };
  } else if (photo.final?.chain !== chain) {
    retire([photo.final?.bitmap]);
    photo.final = { chain, bitmap: null };
  }
  const report =
    cached ??
    (await reading([node?.bitmap], () =>
      encodeOutput(photo, node as Node, live),
    ));
  if (!live()) return;
  photo.output = { chain, report };
  post({ type: 'output', photoId, revision, report });
}

/** The pixels of the source or a step, computed again if they were let go. */
async function frameOf(photo: PhotoState, key: string): Promise<ImageBitmap> {
  photo.used = tick();
  if (key === 'source') return sourceOf(photo);
  const index = photo.jobs.findIndex((job) => job.id === key);
  if (index < 0 || !photo.steps.has(key)) {
    throw new Error('This step has not been calculated yet.');
  }
  const node = await pixelsAt(photo, index, {
    live: () => !photo.dropped,
    status: () => {},
  });
  return node.bitmap;
}

/** A copy to hand to the main thread, scaled down to `maxSide` if it is larger. */
function copyOf(bitmap: ImageBitmap, maxSide = 0): Promise<ImageBitmap> {
  const scale = maxSide ? maxSide / Math.max(bitmap.width, bitmap.height) : 1;
  if (scale >= 1) return createImageBitmap(bitmap);
  return Promise.resolve(
    scaledCopy(
      bitmap,
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
    ),
  );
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

function photoFor(photoId: string): PhotoState {
  const photo = photos.get(photoId);
  if (!photo) throw new Error('This photo is not open.');
  return photo;
}

scope.onmessage = ({ data }) => {
  switch (data.type) {
    case 'config':
      setCanvasLimit(data.config.canvas);
      memoryBudget = data.config.memory;
      break;
    case 'open': {
      const info = openPhoto(data.photoId, data.blob);
      info.then(scheduleSweep, () => undefined);
      if (data.id !== undefined) void reply(data.id, () => info);
      break;
    }
    case 'run': {
      const photo = photos.get(data.photoId);
      if (!photo) break;
      photo.revision = data.revision;
      const { photoId, revision, steps } = data;
      photo.queue = photo.queue
        .then(() => run(photoId, photo, revision, steps))
        .catch((error) => {
          if (error === STALE || photo.revision !== revision) return;
          scope.postMessage({
            type: 'failed',
            photoId,
            revision,
            error: message(error),
          });
        })
        .finally(scheduleSweep);
      break;
    }
    case 'frame':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        const bitmap = await frameOf(photo, data.key);
        return reading([bitmap], () => copyOf(bitmap, data.maxSide));
      });
      break;
    case 'export':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        const bitmap = await frameOf(photo, data.key);
        return reading([bitmap], async () => {
          const encoded = await encodeBitmap(
            bitmap,
            { ...DEFAULT_OUTPUT, format: data.format, quality: data.quality },
            photo.sourceType,
          );
          return encoded.blob;
        });
      });
      break;
    case 'drop': {
      const photo = photos.get(data.photoId);
      photos.delete(data.photoId);
      if (photo) drop(photo);
      break;
    }
  }
};
