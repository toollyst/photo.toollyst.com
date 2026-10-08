import { hashString, stableStringify } from '../core/hash';
import type { LayerData, Size } from '../core/types';
import { getLayerSpec, type LayerKind } from '../layers';
import type {
  LayerRenderer,
  PdfSettings,
  RenderContext,
} from '../layers/define';
import { isMaskable, layerSchema } from '../layers/define';
import { PAGE_SIZES } from '../layers/pdf/spec';
import { photoRefs } from '../layers/refs';
import { renderers } from '../layers/renderers';
import { isOutlineProblem, type TextOutline } from '../layers/text/outline';
import { outlineText } from '../layers/text/outline-fonts';
import { normalizeProps, type PropSchema } from '../schema';
import { type SvgPart, svgPlan } from '../svg/plan';
import {
  clippedMarkup,
  groupMarkup,
  type SvgIds,
  svgDocument,
  svgIds,
  vectorMarkup,
} from '../svg/vectors';
import { areaCanvas, isEmptyMask } from './area';
import {
  createCanvas,
  fitScale,
  scaledCopy,
  setCanvasLimit,
  toBitmap,
} from './canvas';
import { DEFAULT_OUTPUT, encodeBitmap, thumbnailOf } from './encode';
import { type MaskSources, type MaskValues, maskOf } from './mask';
import { type PdfPlacement, writePdf } from './pdf';
import type {
  AreaJob,
  AreaReport,
  BakeReport,
  DocumentReport,
  OutputReport,
  PreviewReport,
  SourceInfo,
  StepJob,
  StepReport,
  TileReport,
  WorkerMessage,
  WorkerRequest,
} from './protocol';
import { baseMarkup, pictureMarkup } from './svg';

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
 *
 * Large photos are previewed first, as photo editors do: the changed steps
 * are computed on a copy about the size of a screen and shown right away,
 * then, once the edits settle, at full size. Downloads always use full size.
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

/** A step computed on the preview copy. */
type Preview = {
  chain: string;
  bitmap: ImageBitmap | null;
  settings: Settings;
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
  /** The source's size, known once it is decoded. */
  size: Size | null;
  /** The source scaled down for previews; `null` until made or once let go. */
  proxy: ImageBitmap | null;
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

/**
 * Assets (pixels kept apart from the steps), by id. An id always means the
 * same pixels, so every photo shares them. The file stays; the decoded
 * pixels are a cache like the steps', let go under memory pressure.
 */
type AssetState = {
  blob: Blob;
  bitmap: ImageBitmap | null;
  decoding: Promise<ImageBitmap> | null;
  used: number;
};

const assets = new Map<string, AssetState>();

/** Previews are computed on a copy this many pixels on the long side. */
const PREVIEW_SIDE = 2048;
/** Photos up to this long side are quick enough to preview at full size. */
const PREVIEW_FROM = 2560;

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
  if (photo.proxy) out.add(photo.proxy);
  for (const entry of [...photo.steps.values(), ...photo.previews.values()]) {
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
  for (const asset of assets.values()) {
    if (asset.bitmap) live.add(asset.bitmap);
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
 * recently used first, then previews, then in-between steps. The newest photo's source and
 * result stay, and so does every result another photo reads.
 */
function trim() {
  const all = [...photos.values()];
  const decoded = [...assets.values()].filter((asset) => asset.bitmap);
  let total =
    bytesOf(new Set(all.flatMap((photo) => [...held(photo)]))) +
    bytesOf(decoded.map((asset) => asset.bitmap as ImageBitmap));
  if (total <= memoryBudget) return;
  // Decoded assets first: decoding them again is quick.
  for (const asset of decoded.sort((a, b) => a.used - b.used)) {
    if (total <= memoryBudget) return;
    const bitmap = asset.bitmap as ImageBitmap;
    asset.bitmap = null;
    total -= bytesOf([bitmap]);
    retire([bitmap]);
  }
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
    photo.proxy = null;
    for (const entry of photo.steps.values()) entry.bitmap = null;
    for (const entry of photo.previews.values()) entry.bitmap = null;
    if (photo.final) photo.final.bitmap = null;
    retire([...bitmaps]);
  }
  // Previews go first: they are quick to compute again.
  const oldest = (kind: 'previews' | 'steps') =>
    byAge
      .flatMap((photo) =>
        [...photo[kind].values()].map((entry) => ({ photo, entry })),
      )
      .sort((a, b) => a.entry.used - b.entry.used);
  const entries = [...oldest('previews'), ...oldest('steps')];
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
      photo.size = { width: bitmap.width, height: bitmap.height };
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
    size: null,
    proxy: null,
    previews: new Map(),
    wake: null,
    revision: 0,
    jobs: [],
    chains: [],
    steps: new Map(),
    reports: new Map(),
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
  photo.proxy = null;
  photo.steps.clear();
  photo.previews.clear();
  photo.final = null;
  photo.wake?.();
  retire([...bitmaps]);
}

/* ---------- assets ---------- */

/** An asset's pixels, decoded again if they were let go; null when unknown. */
function assetPixels(assetId: string): Promise<ImageBitmap | null> {
  const asset = assets.get(assetId);
  if (!asset) return Promise.resolve(null);
  asset.used = tick();
  if (asset.bitmap) return Promise.resolve(asset.bitmap);
  asset.decoding ??= createImageBitmap(asset.blob).then(
    (bitmap) => {
      asset.decoding = null;
      if (assets.get(assetId) !== asset) {
        retire([bitmap]);
        throw new Error('These pixels are gone.');
      }
      asset.bitmap = bitmap;
      scheduleSweep();
      return bitmap;
    },
    (error: unknown) => {
      asset.decoding = null;
      throw error;
    },
  );
  return asset.decoding;
}

function setAsset(assetId: string, blob: Blob | null) {
  const previous = assets.get(assetId);
  if (previous?.blob === blob) return;
  if (previous) {
    assets.delete(assetId);
    retire([previous.bitmap]);
  }
  if (blob) {
    assets.set(assetId, { blob, bitmap: null, decoding: null, used: tick() });
  }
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

/**
 * Mixes a pixel layer's result over its input with the layer's opacity, blend
 * mode and mask (alpha: where the layer shows).
 */
function blendOver(
  below: ImageBitmap,
  layer: ImageBitmap,
  opacity: number,
  blend: string,
  overlay = false,
  mask: OffscreenCanvas | null = null,
): ImageBitmap {
  // A full-strength normal layer replaces what's below, unless it only holds
  // an overlay, which always goes over its input.
  if (!overlay && !mask && opacity >= 100 && blend === 'source-over') {
    return layer;
  }
  const { width, height } = below;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(below, 0, 0);
  if (!mask) {
    context.globalAlpha = opacity / 100;
    context.globalCompositeOperation = blend as GlobalCompositeOperation;
    context.drawImage(layer, 0, 0, width, height);
    layer.close();
    return canvas.transferToImageBitmap();
  }
  // The layer blended in full, then mixed with what's below by mask × opacity:
  // below × (1 − m) + blended × m, added up in premultiplied color.
  let blended: ImageBitmap | OffscreenCanvas = layer;
  if (overlay || blend !== 'source-over') {
    const [full, fullContext] = createCanvas(width, height);
    fullContext.drawImage(below, 0, 0);
    fullContext.globalCompositeOperation = blend as GlobalCompositeOperation;
    fullContext.drawImage(layer, 0, 0, width, height);
    blended = full;
  }
  const [shown, shownContext] = createCanvas(width, height);
  shownContext.drawImage(blended, 0, 0, width, height);
  shownContext.globalAlpha = opacity / 100;
  shownContext.globalCompositeOperation = 'destination-in';
  shownContext.drawImage(mask, 0, 0);
  context.globalAlpha = opacity / 100;
  context.globalCompositeOperation = 'destination-out';
  context.drawImage(mask, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'lighter';
  context.drawImage(shown, 0, 0);
  layer.close();
  return canvas.transferToImageBitmap();
}

async function computeStep(
  input: ImageBitmap,
  step: StepJob,
  inherited: Settings,
  status: RenderContext['status'],
  others: Map<string, ImageBitmap | null>,
  scale: number,
  sources: MaskSources,
  under: ImageBitmap | null = null,
) {
  const context: RenderContext = {
    ...inherited,
    photo: (id) => (others.has(id) ? (others.get(id) ?? null) : null),
    asset: assetPixels,
    status,
    scale,
    under,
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
        const mask = isMaskable(spec)
          ? await maskOf(
              props as unknown as MaskValues,
              current,
              status,
              sources,
            )
          : null;
        out = blendOver(
          current,
          out,
          Number(props.opacity),
          String(props.blend),
          spec.overlay,
          mask,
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

/** Other photos a step reads: its layers', and those of what it clips by. */
const jobRefs = (step: StepJob): string[] => [
  ...photoRefs(step.layers),
  ...Object.values(step.clips ?? {})
    .flat()
    .flatMap(jobRefs),
];

/** Chains of every step: each covers the step, the ones before it, and the photos it reads. */
function chainsOf(steps: StepJob[]): string[] {
  let chain = 'source';
  return steps.map((step) => {
    const refs = step.enabled ? jobRefs(step) : [];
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
  /** Reports each preview computed for a step whose full-size result is out of date. */
  preview?: (report: PreviewReport) => void;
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

/**
 * Computes a step on `input`, with the other photos it reads. On a board,
 * `under` is the picture under the board. Both must be pinned.
 */
async function computeWith(
  input: Node,
  step: StepJob,
  work: Work,
  scale: number,
  under: ImageBitmap | null = null,
) {
  if (!work.live()) throw STALE;
  const refs = step.enabled ? photoRefs(step.layers) : [];
  const others = new Map<string, ImageBitmap | null>();
  try {
    for (const id of refs) {
      const pixels = work.restoring ? photoPixels(id) : await shownPixels(id);
      pin([pixels]);
      others.set(id, pixels);
    }
    return await computeStep(
      input.bitmap,
      step,
      input.settings,
      work.status,
      others,
      scale,
      maskSources(input.bitmap, step, work, scale),
      under,
    );
  } finally {
    unpin([...others.values()]);
  }
}

/**
 * What a step's masks draw from: kept pixels by asset id, and what it clips
 * by, drawn alone on a clear picture the size of `size` at `scale`.
 */
function maskSources(
  size: Size,
  step: StepJob,
  work: Work,
  scale: number,
): MaskSources {
  return {
    asset: assetPixels,
    clip: async (id) => {
      const jobs = step.clips?.[id];
      return jobs?.length ? drawAlone(jobs, size, work, scale) : null;
    },
  };
}

/** `jobs` drawn on a clear picture `size` big: new pixels the caller closes. */
async function drawAlone(
  jobs: StepJob[],
  size: Size,
  work: Work,
  scale: number,
): Promise<ImageBitmap> {
  const [blank] = createCanvas(size.width, size.height);
  const clear: Node = {
    bitmap: blank.transferToImageBitmap(),
    settings: NO_SETTINGS,
  };
  const drawn = await reading([clear.bitmap], () =>
    compose(clear, jobs, work, scale),
  );
  if (drawn.bitmap !== clear.bitmap) clear.bitmap.close();
  return drawn.bitmap;
}

/** Index of the first step of the board that step `index` is on. */
function boardStart(jobs: StepJob[], index: number): number {
  const id = jobs[index].board;
  let start = index;
  while (start > 0 && jobs[start - 1].board === id) start--;
  return start;
}

/**
 * A board's steps `jobs`, from its first, drawn onto a see-through buffer
 * the size of `base` and blended onto `base` with the board's opacity, blend
 * mode and mask (the first step's `board` layer). Effects on the board touch
 * only what is on it; on a board `from` below, the buffer starts as a copy
 * of `base`, so they change the picture under it. `base` must be pinned.
 */
async function computeBoard(
  base: Node,
  jobs: StepJob[],
  work: Work,
  scale: number,
) {
  const [first] = jobs;
  if (!first.enabled) {
    return { bitmap: base.bitmap, settings: base.settings, passthrough: true };
  }
  const [blank, context] = createCanvas(base.bitmap.width, base.bitmap.height);
  if (first.boardFrom === 'below') context.drawImage(base.bitmap, 0, 0);
  let buffer: Node = {
    bitmap: blank.transferToImageBitmap(),
    settings: base.settings,
  };
  let error: string | undefined;
  // A board that starts as a copy of what is under it already shows it.
  const under = first.boardFrom === 'below' ? null : base.bitmap;
  for (const job of jobs) {
    const input = buffer;
    const computed = await reading([input.bitmap], () =>
      computeWith(input, job, work, scale, under),
    );
    error ??= computed.error;
    // Buffers belong to this computation alone: no photo holds them.
    if (computed.bitmap !== input.bitmap) input.bitmap.close();
    buffer = { bitmap: computed.bitmap, settings: computed.settings };
  }
  const own = first.layers[0];
  const spec = getLayerSpec('board');
  const props = normalizeProps(
    spec ? layerSchema(spec) : {},
    own?.kind === 'board' ? own.props : {},
  );
  const mask = await reading([buffer.bitmap], () =>
    maskOf(
      props as unknown as MaskValues,
      base.bitmap,
      work.status,
      maskSources(base.bitmap, first, work, scale),
    ),
  );
  const bitmap = blendOver(
    base.bitmap,
    buffer.bitmap,
    Number(props.opacity),
    String(props.blend),
    true,
    mask,
  );
  return { bitmap, settings: buffer.settings, passthrough: false, error };
}

/** Reports kept per photo for going back; the oldest go first. */
const REPORTS_KEPT = 300;

function remember(photo: PhotoState, report: StepReport) {
  photo.reports.delete(report.chain);
  photo.reports.set(report.chain, report);
  if (photo.reports.size > REPORTS_KEPT) {
    const oldest = photo.reports.keys().next().value;
    if (oldest !== undefined) photo.reports.delete(oldest);
  }
}

async function computeAt(
  photo: PhotoState,
  index: number,
  step: StepJob,
  chain: string,
  work: Work,
): Promise<Node> {
  // A board's step is its board so far, over what is below the board.
  const start = step.board ? boardStart(photo.jobs, index) : index;
  const input = await pixelsAt(photo, start - 1, work);
  return reading([input.bitmap], async () => {
    const computed = step.board
      ? await computeBoard(input, photo.jobs.slice(start, index + 1), work, 1)
      : await computeWith(input, step, work, 1);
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
    remember(photo, report);
    // Keep memory in check between the steps of a long run.
    scheduleSweep();
    if (!work.live()) throw STALE;
    return { bitmap, settings: computed.settings };
  });
}

/* ---------- previews ---------- */

/** How much smaller previews are than the photo; 1 when it is small enough to preview as it is. */
function previewScale(photo: PhotoState): number {
  if (!photo.size) return 1;
  const side = Math.max(photo.size.width, photo.size.height);
  return side > PREVIEW_FROM ? PREVIEW_SIDE / side : 1;
}

/** The source scaled down for previews, made again if it was let go. */
async function proxyOf(photo: PhotoState): Promise<ImageBitmap> {
  if (photo.proxy) return photo.proxy;
  const source = await sourceOf(photo);
  if (!photo.proxy) {
    const scale = previewScale(photo);
    photo.proxy = scaledCopy(
      source,
      Math.max(1, Math.round(source.width * scale)),
      Math.max(1, Math.round(source.height * scale)),
    );
  }
  return photo.proxy;
}

/** The preview under step `index`: the proxy, or the step before's preview. */
function previewBelow(
  photo: PhotoState,
  index: number,
  work: Work,
): Promise<Node> {
  return index > 0
    ? previewAt(photo, index - 1, work)
    : proxyOf(photo).then((bitmap) => ({ bitmap, settings: NO_SETTINGS }));
}

/**
 * The preview after step `index` of the photo's last run, computed on the
 * smaller copy from the closest preview kept.
 */
async function previewAt(
  photo: PhotoState,
  index: number,
  work: Work,
): Promise<Node> {
  const proxy = await proxyOf(photo);
  const scale = proxy.width / (photo.size as Size).width;
  let node: Node = { bitmap: proxy, settings: NO_SETTINGS };
  let start = 0;
  for (let i = index; i >= 0; i--) {
    const kept = photo.previews.get(photo.jobs[i].id);
    if (kept?.chain === photo.chains[i] && kept.bitmap) {
      kept.used = tick();
      node = { bitmap: kept.bitmap, settings: kept.settings };
      start = i + 1;
      break;
    }
  }
  for (let i = start; i <= index; i++) {
    const step = photo.jobs[i];
    const chain = photo.chains[i];
    const first = step.board ? boardStart(photo.jobs, i) : i;
    // A board's step starts again from what is below the board.
    const input = first < i ? await previewBelow(photo, first, work) : node;
    const computed = await reading([input.bitmap], () =>
      step.board
        ? computeBoard(input, photo.jobs.slice(first, i + 1), work, scale)
        : computeWith(input, step, work, scale),
    );
    const bitmap = computed.bitmap;
    if (photo.chains[i] !== chain || photo.dropped) {
      if (bitmap !== input.bitmap) bitmap.close();
      throw STALE;
    }
    const previous = photo.previews.get(step.id);
    if (previous?.bitmap) retire([previous.bitmap]);
    photo.previews.set(step.id, {
      chain,
      bitmap,
      settings: computed.settings,
      used: tick(),
    });
    scheduleSweep();
    if (!work.live()) throw STALE;
    if (photo.steps.get(step.id)?.chain !== chain) {
      work.preview?.({
        stepId: step.id,
        chain,
        width: Math.max(1, Math.round(bitmap.width / scale)),
        height: Math.max(1, Math.round(bitmap.height / scale)),
      });
    }
    node = { bitmap, settings: computed.settings };
  }
  return node;
}

/** Waits `ms` before a full-size pass; a newer run ends the wait early. */
function settle(photo: PhotoState, ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      if (photo.wake === done) photo.wake = null;
      resolve();
    };
    const timer = setTimeout(done, ms);
    photo.wake = done;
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

/** Steps `start`–`end` (one step or a whole board) on a clear picture, cut to what they draw. */
async function svgPicture(
  photo: PhotoState,
  part: Extract<SvgPart, { type: 'picture' }>,
  image: Size,
  work: Work,
): Promise<string> {
  const [blank] = createCanvas(image.width, image.height);
  const clear: Node = {
    bitmap: blank.transferToImageBitmap(),
    settings: NO_SETTINGS,
  };
  const jobs = photo.jobs.slice(part.start, part.end + 1);
  try {
    const computed = await reading([clear.bitmap], () =>
      jobs[0].board
        ? computeBoard(clear, jobs, work, 1)
        : computeWith(clear, jobs[0], work, 1),
    );
    try {
      return await pictureMarkup(computed.bitmap);
    } finally {
      if (computed.bitmap !== clear.bitmap) computed.bitmap.close();
    }
  } finally {
    clear.bitmap.close();
  }
}

type VectorPart = Exclude<SvgPart, { type: 'picture' }>;

/**
 * A vector part as SVG; its text as outlines, loaded here. Null when some
 * text could not be outlined (its font's files did not load, a letter it
 * lacks): the part then goes in as a picture.
 */
async function svgVectors(
  part: VectorPart,
  image: Size,
  ids: SvgIds,
): Promise<string | null> {
  const layers = part.type === 'vector' ? [part.layer] : part.layers;
  const marks: string[] = [];
  // A clipped vector's mask goes around it; what is in it draws unmasked.
  const unmasked = (layer: LayerData) =>
    part.clip && part.type === 'vector'
      ? { ...layer, props: { ...layer.props, mask: 'none' } }
      : layer;
  for (const each of layers) {
    const layer = unmasked(each);
    let text: TextOutline | undefined;
    if (layer.kind === 'text') {
      const props = normalizedProps(layer);
      const outline = props ? await outlineText(props, image) : null;
      if (!outline || isOutlineProblem(outline)) return null;
      text = outline;
    }
    marks.push(vectorMarkup(layer.kind, layer.props, image, ids, text) ?? '');
  }
  const body =
    part.type === 'vector'
      ? (marks[0] ?? '')
      : groupMarkup(part.opacity, marks);
  return part.clip ? clippedMarkup(part.clip, body, image, ids) : body;
}

/** A layer's props with every one filled in, as its renderer gets them. */
function normalizedProps(layer: LayerData) {
  const spec = getLayerSpec(layer.kind);
  return spec
    ? (normalizeProps(layerSchema(spec), layer.props) as Record<
        string,
        unknown
      >)
    : null;
}

/** The photo's last run as an SVG file, at full size (see `svgPlan`). */
async function encodeSvg(photo: PhotoState): Promise<Blob> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const plan = svgPlan(photo.jobs);
  const base = await pixelsAt(photo, plan.base, work);
  return reading([base.bitmap], async () => {
    const image = { width: base.bitmap.width, height: base.bitmap.height };
    const ids = svgIds();
    const parts = [await baseMarkup(base.bitmap, photo.sourceType)];
    for (const part of plan.parts) {
      if (part.type === 'picture') {
        parts.push(await svgPicture(photo, part, image, work));
        continue;
      }
      const vectors = await svgVectors(part, image, ids);
      parts.push(
        vectors ??
          (await svgPicture(
            photo,
            part.type === 'vector'
              ? { type: 'picture', start: part.index, end: part.index }
              : { type: 'picture', start: part.start, end: part.end },
            image,
            work,
          )),
      );
    }
    return new Blob([svgDocument(image, parts)], { type: 'image/svg+xml' });
  });
}

/* ---------- baking ---------- */

/**
 * `jobs` drawn over `start` (at full size unless `scale` says less), a
 * board's steps together as a run draws them. `start` must be pinned; the
 * result is `start` itself when nothing changed it, otherwise new pixels
 * the caller closes.
 */
async function compose(
  start: Node,
  jobs: StepJob[],
  work: Work,
  scale = 1,
): Promise<Node> {
  let node = start;
  for (let i = 0; i < jobs.length; ) {
    const job = jobs[i];
    let end = i + 1;
    if (job.board) {
      while (end < jobs.length && jobs[end].board === job.board) end++;
    }
    const input = node;
    const computed = await reading([input.bitmap], () =>
      job.board
        ? computeBoard(input, jobs.slice(i, end), work, scale)
        : computeWith(input, job, work, scale),
    );
    if (computed.bitmap !== input.bitmap && input.bitmap !== start.bitmap) {
      input.bitmap.close();
    }
    node = { bitmap: computed.bitmap, settings: computed.settings };
    i = end;
  }
  return node;
}

/**
 * The result of `under`, the steps at the bottom of the photo: the last
 * run's pixels when it ran the same steps, else drawn from the source (a
 * proposal that was never run). `owned` pixels are the caller's to close.
 */
async function underOf(
  photo: PhotoState,
  under: StepJob[],
  work: Work,
): Promise<{ node: Node; owned: boolean }> {
  if (!under.length) {
    return {
      node: { bitmap: await sourceOf(photo), settings: NO_SETTINGS },
      owned: false,
    };
  }
  const index = under.length - 1;
  if (
    photo.jobs[index]?.id === under[index].id &&
    photo.chains[index] === chainsOf(under)[index]
  ) {
    return { node: await pixelsAt(photo, index, work), owned: false };
  }
  const source = await sourceOf(photo);
  const node = await reading([source], () =>
    compose({ bitmap: source, settings: NO_SETTINGS }, under, work),
  );
  return { node, owned: node.bitmap !== source };
}

/** The share of the frame the smallest cut takes, so its box never grows. */
const MIN_CUT = 0.01;

/** Grows a cut `[from, from + size)` to at least `least`, inside `[0, total)`. */
function atLeast(from: number, size: number, least: number, total: number) {
  if (size >= least) return [from, size];
  const grown = Math.min(total, least);
  const start = Math.max(
    0,
    Math.min(from - Math.floor((grown - size) / 2), total - grown),
  );
  return [start, grown];
}

/** The pixels cut to what is drawn on them, as a PNG; null when nothing is. */
async function cutOut(bitmap: ImageBitmap): Promise<BakeReport | null> {
  const { width, height } = bitmap;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4 + 3] === 0) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right < 0) return null;
  // The box of a layer is never under 1% of the frame: a smaller cut gets a
  // clear margin rather than being stretched.
  const [x, w] = atLeast(
    left,
    right - left + 1,
    Math.ceil(width * MIN_CUT),
    width,
  );
  const [y, h] = atLeast(
    top,
    bottom - top + 1,
    Math.ceil(height * MIN_CUT),
    height,
  );
  const [cut, cutContext] = createCanvas(w, h);
  cutContext.drawImage(canvas, -x, -y);
  return {
    blob: await cut.convertToBlob({ type: 'image/png' }),
    x,
    y,
    width: w,
    height: h,
    frame: { width, height },
  };
}

/**
 * An area selection as a mask over its picture (the result of `area.under`),
 * at full size.
 */
async function areaMask(
  photo: PhotoState,
  area: AreaJob,
  work: Work,
): Promise<OffscreenCanvas> {
  const base = await underOf(photo, area.under, work);
  try {
    const picture = base.node.bitmap;
    return await reading([picture], () =>
      areaCanvas(area, picture, {
        status: work.status,
        layer: (jobs) => drawAlone(jobs, picture, work, 1),
        under: async (jobs, use) => {
          const sample = await underOf(photo, jobs, work);
          try {
            return await reading([sample.node.bitmap], () =>
              use(sample.node.bitmap),
            );
          } finally {
            if (sample.owned) sample.node.bitmap.close();
          }
        },
      }),
    );
  } finally {
    if (base.owned) base.node.bitmap.close();
  }
}

/** An area as a PNG mask over its whole picture (the `area` request). */
async function areaFile(
  photo: PhotoState,
  area: AreaJob,
): Promise<AreaReport | null> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const mask = await areaMask(photo, area, work);
  if (isEmptyMask(mask)) return null;
  return {
    blob: await mask.convertToBlob({ type: 'image/png' }),
    frame: { width: mask.width, height: mask.height },
  };
}

/** Pixels with only what is inside the mask kept, as new pixels. */
function keepInside(bitmap: ImageBitmap, mask: OffscreenCanvas): ImageBitmap {
  const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
  context.drawImage(bitmap, 0, 0);
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(mask, 0, 0, bitmap.width, bitmap.height);
  return canvas.transferToImageBitmap();
}

/** Steps drawn into pixels of their own, at full size (see the `bake` request). */
async function bake(
  photo: PhotoState,
  under: StepJob[],
  draw: StepJob[],
  clear: boolean,
  area?: AreaJob,
): Promise<BakeReport | null> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const base = await underOf(photo, under, work);
  try {
    return await reading([base.node.bitmap], async () => {
      const { width, height } = base.node.bitmap;
      let start = base.node;
      if (clear) {
        const [blank] = createCanvas(width, height);
        start = {
          bitmap: blank.transferToImageBitmap(),
          settings: base.node.settings,
        };
      }
      try {
        const result = await reading([start.bitmap], () =>
          compose(start, draw, work),
        );
        try {
          if (!area) return await cutOut(result.bitmap);
          const mask = await reading([result.bitmap], () =>
            areaMask(photo, area, work),
          );
          const inside = keepInside(result.bitmap, mask);
          try {
            return await cutOut(inside);
          } finally {
            inside.close();
          }
        } finally {
          if (result.bitmap !== start.bitmap) result.bitmap.close();
        }
      } finally {
        if (clear) start.bitmap.close();
      }
    });
  } finally {
    if (base.owned) base.node.bitmap.close();
  }
}

async function run(
  photoId: string,
  photo: PhotoState,
  revision: number,
  steps: StepJob[],
  settleMs: number,
) {
  const live = () => photo.revision === revision && !photo.dropped;
  if (!live()) return;
  const post = (msg: WorkerMessage) => scope.postMessage(msg);
  photo.used = tick();

  const chains = chainsOf(steps);
  photo.jobs = steps;
  photo.chains = chains;
  const ids = new Set(steps.map((step) => step.id));
  for (const map of [photo.steps, photo.previews]) {
    for (const [id, entry] of map) {
      if (ids.has(id)) continue;
      map.delete(id);
      retire([entry.bitmap]);
    }
  }
  // Steps that didn't change report right away; the rest as they finish.
  // Ones computed before (an undo) report as they were.
  steps.forEach((step, index) => {
    const entry = photo.steps.get(step.id);
    const report =
      entry?.chain === chains[index]
        ? entry.report
        : photo.reports.get(chains[index]);
    if (report) post({ type: 'step', photoId, revision, report });
  });

  const chain = chains.at(-1) ?? 'source';
  const cached = photo.output?.chain === chain ? photo.output.report : null;
  const changed = steps.some(
    (step, index) => photo.steps.get(step.id)?.chain !== chains[index],
  );
  if (!cached && changed && previewScale(photo) < 1) {
    try {
      await previewAt(photo, steps.length - 1, {
        live,
        status: (text) =>
          post({ type: 'status', photoId, revision, message: text }),
        preview: (report) =>
          post({ type: 'preview', photoId, revision, report }),
      });
    } catch (error) {
      // A preview that fails is skipped; the full-size pass still runs.
      if (error === STALE) return;
    }
    await settle(photo, settleMs);
    if (!live()) return;
  }
  const node = cached
    ? null
    : await pixelsAt(photo, steps.length - 1, {
        live,
        status: (text) =>
          post({ type: 'status', photoId, revision, message: text }),
        report: (report) => post({ type: 'step', photoId, revision, report }),
      });
  if (!live()) return;
  // Without a preview the steps above were quick; the encoding waits instead.
  if (node && previewScale(photo) >= 1) {
    await settle(photo, settleMs);
    if (!live()) return;
  }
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

/**
 * The pixels of the source or a step, computed again if they were let go.
 * With `preview`, a step whose full-size result isn't ready yet gives its
 * preview instead, so the screen never waits for the full-size pass.
 */
async function frameOf(
  photo: PhotoState,
  key: string,
  preview = false,
): Promise<ImageBitmap> {
  photo.used = tick();
  if (key === 'source') return sourceOf(photo);
  const index = photo.jobs.findIndex((job) => job.id === key);
  if (index < 0 || !(photo.steps.has(key) || photo.previews.has(key))) {
    throw new Error('This step has not been calculated yet.');
  }
  const entry = photo.steps.get(key);
  const ready = entry?.chain === photo.chains[index] && entry.bitmap;
  if (preview && !ready && previewScale(photo) < 1) {
    const node = await previewAt(photo, index, {
      live: () => !photo.dropped,
      status: () => {},
    });
    return node.bitmap;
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
      photo.wake?.();
      const { photoId, revision, steps, settle = 0 } = data;
      photo.queue = photo.queue
        .then(() => run(photoId, photo, revision, steps, settle))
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
        const bitmap = await frameOf(photo, data.key, data.preview);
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
    case 'svg':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        // After the run in progress, so the file has the latest edits.
        await photo.queue;
        return encodeSvg(photo);
      });
      break;
    case 'asset':
      setAsset(data.assetId, data.blob);
      scheduleSweep();
      break;
    case 'bake':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        // After the run in progress, so its pixels can be used.
        await photo.queue;
        return bake(photo, data.under, data.draw, data.clear, data.area);
      });
      break;
    case 'area':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        // After the run in progress, so its pixels can be used.
        await photo.queue;
        return areaFile(photo, data.area);
      });
      break;
    case 'flush':
      photos.get(data.photoId)?.wake?.();
      break;
    case 'drop': {
      const photo = photos.get(data.photoId);
      photos.delete(data.photoId);
      if (photo) drop(photo);
      break;
    }
  }
};
