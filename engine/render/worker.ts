import { hashString, stableStringify } from '../core/hash';
import type { OutputSettings } from '../core/types';
import { getLayerSpec, type LayerKind } from '../layers';
import type { LayerRenderer, RenderContext } from '../layers/define';
import { layerSchema } from '../layers/define';
import { renderers } from '../layers/renderers';
import { normalizeProps, type PropSchema } from '../schema';
import { createCanvas, toBitmap } from './canvas';
import { DEFAULT_OUTPUT, encodeBitmap, thumbnailOf } from './encode';
import type {
  StepJob,
  StepReport,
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

type Entry = {
  chain: string;
  bitmap: ImageBitmap;
  output: OutputSettings | null;
  report: StepReport;
};

type PhotoState = {
  source: Promise<ImageBitmap>;
  sourceType: string;
  revision: number;
  steps: Map<string, Entry>;
  /** Runs one at a time, so a newer run never frees pixels an older one is reading. */
  queue: Promise<void>;
};

const photos = new Map<string, PhotoState>();

const message = (error: unknown) =>
  error instanceof Error ? error.message : 'This step failed.';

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
  inherited: OutputSettings | null,
) {
  const context: RenderContext = { output: inherited };
  if (!step.enabled) {
    return { bitmap: input, output: inherited, passthrough: true };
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
      output: context.output,
      passthrough: current === input,
    };
  } catch (error) {
    if (current !== input) current.close();
    return {
      bitmap: input,
      output: inherited,
      passthrough: true,
      error: message(error),
    };
  }
}

/** Closes bitmaps that no step and no source uses any more. */
function release(photo: PhotoState, source: ImageBitmap, stale: ImageBitmap[]) {
  const live = new Set<ImageBitmap>([source]);
  for (const entry of photo.steps.values()) live.add(entry.bitmap);
  for (const bitmap of stale) if (!live.has(bitmap)) bitmap.close();
}

async function run(photoId: string, revision: number, steps: StepJob[]) {
  const photo = photos.get(photoId);
  if (!photo || photo.revision !== revision) return;
  const source = await photo.source;
  const stale: ImageBitmap[] = [];
  const post = (msg: WorkerMessage) => scope.postMessage(msg);
  try {
    let input = source;
    let output: OutputSettings | null = null;
    let chain = 'source';
    for (const step of steps) {
      if (photo.revision !== revision) return;
      chain = hashString(chain + stableStringify(step));
      let entry = photo.steps.get(step.id);
      if (entry?.chain !== chain) {
        const computed = await computeStep(input, step, output);
        const next: Entry = {
          chain,
          bitmap: computed.bitmap,
          output: computed.output,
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
      output = entry.output;
    }

    const ids = new Set(steps.map((step) => step.id));
    for (const [id, entry] of photo.steps) {
      if (ids.has(id)) continue;
      stale.push(entry.bitmap);
      photo.steps.delete(id);
    }
    if (photo.revision !== revision) return;

    if (input === source && !output) {
      post({
        type: 'output',
        photoId,
        revision,
        report: {
          blob: null,
          width: source.width,
          height: source.height,
          thumb: null,
        },
      });
      return;
    }
    const encoded = await encodeBitmap(
      input,
      output ?? DEFAULT_OUTPUT,
      photo.sourceType,
    );
    const thumb = await thumbnailOf(await createImageBitmap(encoded.blob));
    post({
      type: 'output',
      photoId,
      revision,
      report: {
        blob: encoded.blob,
        width: encoded.width,
        height: encoded.height,
        thumb,
        note: encoded.note,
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
      photos.set(data.photoId, {
        source: createImageBitmap(data.blob),
        sourceType: data.blob.type,
        revision: 0,
        steps: new Map(),
        queue: Promise.resolve(),
      });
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
