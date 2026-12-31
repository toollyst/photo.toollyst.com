import { hashString, stableStringify } from '../../core/hash';
import { getLayerSpec, layerSpecs } from '../../layers';
import { layerSchema } from '../../layers/define';
import { normalizeProps } from '../../schema';
import { reading } from '../cache';
import { gpuDevice } from '../gpu/device';
import { otherOfPicture } from '../gpu/other-photo';
import { closePicture, floatsOf, pictureOfBitmap } from '../gpu/picture';
import { computeStep, pixelsAt } from '../pipeline';
import { exactSteps } from '../scene-exact';
import { sourceOf } from '../sources';
import { NO_SETTINGS, photos, SILENT } from '../state';
import { pictureOf as surfacePicture } from '../surface';
import { benchProps, canvasStep, gpuContext, gpuLayer } from './bench';
import { DRAWING_CASES } from './bench-drawing';
import { benchLayerSources } from './bench-exact-copies';
import { extrudeMapGate, extrudeTilesGate } from './bench-extrude';
import { dragTimes, gpuHeld, hdrTimes } from './bench-hdr';
import { LENS_GATES } from './bench-lens';
import { MEMBRANE_GATES } from './bench-membrane';
import { PERFORMANCE_GATES } from './bench-performance';
import {
  bytesOf,
  farthest,
  layerApart,
  OTHER_PHOTO,
  otherPhotoOf,
  pictureOf,
  shownApart,
} from './bench-pictures';
import { RANK_GATES } from './bench-rank';
import { RED_EYE_GATES } from './bench-red-eye';
import { SPOT_GATES } from './bench-spots';
import { bytesHash, type Golden, goldenApart, goldenOf } from './golden';

/*
 * Worker only. The release gates' hooks that outlive the 8-bit engine
 * (docs/high-bit-pipeline.md §4, §5 P7):
 * - G3's goldens: each layer's 8-bit result on the bench's picture frozen
 *   (`golden-record`, `golden.ts`'s fingerprint), and the GPU engine held
 *   to it (`golden-check`), so G3 still has its reference once P7 deletes
 *   the 8-bit engine.
 * - The pipeline against the GPU layer (`pipeline-parity`): the real step
 *   (`computeStep`) against `gpuLayer`, which must be the same.
 * - A scene's pipeline against its steps worked out exactly
 *   (`scene-exact`, `scene-exact.ts`), where its golden is wrong.
 * - G8: losing the GPU device on purpose (`lose-device`), the GPU engine
 *   computing the same again on a new one (`device-loss`), and which
 *   adapter the engine runs on (`adapter`).
 * - G5: both engines' times (`performance-…`, `bench-performance.ts`).
 * - Extrude's map and tiles on the GPU against the CPU's (`extrude-map`,
 *   `extrude-tiles`, `bench-extrude.ts`).
 */

type Props = Record<string, unknown>;

/** One layer on the bench's picture, at a size and scale (below 1, a preview). */
export type GoldenCase = {
  name: string;
  kind: string;
  width: number;
  height: number;
  scale: number;
  /** Its settings: the bench's (`benchProps`) or a drawing case's (`DRAWING_CASES`, by name). */
  from: 'bench' | 'drawing';
};

/** A case's frozen 8-bit result. */
export type GoldenEntry = GoldenCase & {
  /** The settings it was made with, hashed: changed settings are no comparison. */
  settings: string;
  /** The bench's pictures it was made from (this one and the other photo), hashed. */
  input: string;
  /** The 8-bit step failed: its words. */
  error?: string;
  /** The 8-bit step gave its input back (nothing kept: the input is the golden). */
  passthrough?: true;
  golden?: Golden;
  /** The GPU against the 8-bit result when it was recorded (`layerApart`'s max), when the layer had a GPU renderer then. */
  recorded?: number;
};

/** How far the GPU engine is from a case's golden, in levels of 255. */
export type GoldenCheck = {
  name: string;
  /** False when the layer has no GPU renderer yet: nothing compared. */
  ported: boolean;
  max?: number;
  cells?: number;
  over?: number;
  size?: string;
  error?: string;
  /** Both engines failed alike: nothing compared. */
  untested?: string;
  /** The golden no longer applies (its settings or pictures changed): why. */
  stale?: string;
};

/** The cases of a set: every layer kind (full size and a preview) or every drawing case, but `skip`. */
function casesOf(
  set: 'layers' | 'drawing',
  skip: readonly string[],
  width: number,
  height: number,
  kinds?: readonly string[],
): GoldenCase[] {
  const left = (name: string) => !skip.includes(name);
  const wanted = (kind: string) => !kinds || kinds.includes(kind);
  if (set === 'drawing') {
    return Object.entries(DRAWING_CASES)
      .filter(([name, [kind]]) => left(name) && wanted(kind))
      .map(([name, [kind]]) => ({
        name,
        kind,
        width,
        height,
        scale: 1,
        from: 'drawing',
      }));
  }
  const half = {
    width: Math.max(1, Math.round(width / 2)),
    height: Math.max(1, Math.round(height / 2)),
  };
  return Object.keys(layerSpecs)
    .filter((kind) => left(kind) && wanted(kind))
    .flatMap((kind): GoldenCase[] => [
      { name: kind, kind, width, height, scale: 1, from: 'bench' },
      { name: `${kind} at half`, kind, ...half, scale: 0.5, from: 'bench' },
    ]);
}

/** A case's settings as given (hashed into the golden), and as its steps take them. */
function settingsOf(entry: GoldenCase): { given: Props; props: Props } {
  // The bench's assets (a LUT, the Pixels layer's pixels) held first.
  const bench = benchProps(entry.kind);
  if (entry.from === 'bench') return { given: bench, props: bench };
  const drawing = DRAWING_CASES[entry.name];
  if (!drawing) throw new Error(`No drawing case "${entry.name}".`);
  const spec = getLayerSpec(entry.kind);
  if (!spec) throw new Error(`Unknown layer "${entry.kind}".`);
  const [, given] = drawing;
  return { given, props: normalizeProps(layerSchema(spec), given) };
}

/** The bench's pictures for a case, and their hash. */
function inputOf({ width, height }: GoldenCase) {
  const bitmap = pictureOf(width, height);
  const input = [bitmap, otherPhotoOf(width, height)]
    .map((picture) => bytesHash(bytesOf(picture)))
    .join('-');
  return { bitmap, input };
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

type Floats = { data: Float32Array; width: number; height: number };

/** The layer's GPU result on `bitmap` (laid on as its step lays it), or null with no GPU renderer yet. */
async function gpuFloats(
  kind: string,
  props: Props,
  bitmap: ImageBitmap,
  scale: number,
): Promise<Floats | null> {
  const layer = gpuLayer(kind, props);
  if (!layer) return null;
  const device = await gpuDevice();
  const input = pictureOfBitmap(device, bitmap);
  const other = pictureOfBitmap(
    device,
    otherPhotoOf(bitmap.width, bitmap.height),
  );
  try {
    const output = await layer(
      input,
      gpuContext(device, other, scale, {
        width: bitmap.width,
        height: bitmap.height,
      }),
    );
    const data = await floatsOf(device, output);
    const made = { data, width: output.width, height: output.height };
    if (output !== input) closePicture(device, output);
    return made;
  } finally {
    closePicture(device, input);
    closePicture(device, other);
  }
}

/**
 * The pipeline's real step (`computeStep`) of just this layer on `bitmap`
 * (uploaded), at `scale`, given what `gpuLayer` is given (`gpuContext`):
 * the other photo, the bench's other layer to clip by, as a brush draws it
 * (`benchArtOf`). Its result as straight floats, as the GPU holds it.
 */
async function pipelineFloats(
  kind: string,
  props: Props,
  bitmap: ImageBitmap,
  scale: number,
): Promise<Floats & { error?: string }> {
  const device = await gpuDevice();
  const input = pictureOfBitmap(device, bitmap);
  const other = pictureOfBitmap(
    device,
    otherPhotoOf(bitmap.width, bitmap.height),
  );
  const size = { width: bitmap.width, height: bitmap.height };
  const sources = benchLayerSources(device, size);
  try {
    const done = await computeStep(
      device,
      input,
      { id: 'bench', enabled: true, layers: [{ id: 'layer', kind, props }] },
      NO_SETTINGS,
      SILENT,
      new Map([[OTHER_PHOTO, otherOfPicture(device, other)]]),
      scale,
      {
        clip: async (id) => (sources.layer ? sources.layer(id) : null),
        art: sources.art,
      },
    );
    const { width, height } = done.picture;
    const data = await floatsOf(device, done.picture);
    if (done.picture !== input) closePicture(device, done.picture);
    return { data, width, height, error: done.error };
  } finally {
    closePicture(device, input);
    closePicture(device, other);
  }
}

/** Lets go of what a step made, unless it is its input. */
function letGo(made: unknown, input: ImageBitmap) {
  if (made !== input && made instanceof ImageBitmap) made.close();
}

/**
 * Each case's 8-bit result frozen (`goldenOf`), with how far the GPU
 * engine was from it then: every case of the set, or only those of
 * `kinds`.
 */
async function goldenRecord({
  set,
  skip = [],
  width,
  height,
  kinds,
}: {
  set: 'layers' | 'drawing';
  skip?: string[];
  width: number;
  height: number;
  kinds?: string[];
}): Promise<GoldenEntry[]> {
  const out: GoldenEntry[] = [];
  for (const each of casesOf(set, skip, width, height, kinds)) {
    const { given, props } = settingsOf(each);
    const { bitmap, input } = inputOf(each);
    const entry: GoldenEntry = {
      ...each,
      settings: hashString(stableStringify(given)),
      input,
    };
    const done = await canvasStep(each.kind, bitmap, props, each.scale);
    if (done.error) {
      entry.error = done.error;
    } else {
      const made = done.bitmap;
      const bytes = bytesOf(made);
      if (made === bitmap) entry.passthrough = true;
      else entry.golden = goldenOf(bytes, made.width, made.height);
      letGo(made, bitmap);
      const gpu = await gpuFloats(each.kind, props, bitmap, each.scale).catch(
        () => null,
      );
      if (gpu?.data.length === bytes.length) {
        entry.recorded = layerApart(bytes, gpu.data).max;
      }
    }
    out.push(entry);
  }
  return out;
}

/** Each frozen case's GPU result against its golden. */
async function goldenCheck({
  entries,
}: {
  entries: GoldenEntry[];
}): Promise<GoldenCheck[]> {
  const out: GoldenCheck[] = [];
  for (const entry of entries) {
    const { name } = entry;
    let settings: ReturnType<typeof settingsOf>;
    try {
      settings = settingsOf(entry);
    } catch (error) {
      out.push({ name, ported: false, stale: messageOf(error) });
      continue;
    }
    const { bitmap, input } = inputOf(entry);
    if (hashString(stableStringify(settings.given)) !== entry.settings) {
      out.push({ name, ported: true, stale: 'its settings changed' });
      continue;
    }
    if (input !== entry.input) {
      out.push({ name, ported: true, stale: "the bench's picture changed" });
      continue;
    }
    let gpu: Floats | null;
    try {
      gpu = await gpuFloats(entry.kind, settings.props, bitmap, entry.scale);
    } catch (error) {
      const words = messageOf(error);
      out.push(
        words === entry.error
          ? { name, ported: true, untested: words }
          : {
              name,
              ported: true,
              error: entry.error
                ? `8-bit: ${entry.error}; GPU: ${words}`
                : `GPU: ${words}`,
            },
      );
      continue;
    }
    if (!gpu) {
      out.push({ name, ported: false });
      continue;
    }
    if (entry.error) {
      out.push({ name, ported: true, error: `8-bit: ${entry.error}` });
      continue;
    }
    const golden = entry.passthrough
      ? goldenOf(bytesOf(bitmap), bitmap.width, bitmap.height)
      : entry.golden;
    if (!golden) {
      out.push({ name, ported: true, error: 'The golden has no picture.' });
      continue;
    }
    out.push({ name, ported: true, ...goldenApart(golden, gpu) });
  }
  return out;
}

/** The pipeline's step and the GPU layer, apart, in levels of 255 (`max`), at full size and as a preview (`half`). */
export type PipelineParity = { max?: number; half?: number; error?: string };

/**
 * The real step (`computeStep`) against `gpuLayer`, for every layer with a
 * GPU renderer (or `kinds`), as they show: on the bench's picture at
 * `width` × `height` and as a preview (half, scale 0.5). The step is the
 * pipeline's on the GPU (P7), so the two are the same.
 */
async function pipelineParity({
  kinds,
  width,
  height,
}: {
  kinds?: string[];
  width: number;
  height: number;
}): Promise<Record<string, PipelineParity>> {
  const out: Record<string, PipelineParity> = {};
  const all = kinds ?? Object.keys(layerSpecs);
  for (const kind of all) {
    if (!gpuLayer(kind)) continue;
    const result: PipelineParity = {};
    for (const scale of [1, 0.5]) {
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      const bitmap = pictureOf(w, h);
      const props = benchProps(kind);
      try {
        const piped = await pipelineFloats(kind, props, bitmap, scale);
        if (piped.error) throw new Error(`Pipeline: ${piped.error}`);
        const gpu = await gpuFloats(kind, props, bitmap, scale);
        if (!gpu) throw new Error('No GPU renderer.');
        if (gpu.width !== piped.width || gpu.height !== piped.height) {
          throw new Error(
            `The pipeline makes ${piped.width}×${piped.height}, the GPU layer ${gpu.width}×${gpu.height}.`,
          );
        }
        const apart = shownApart(piped.data, gpu.data);
        if (scale === 1) result.max = apart;
        else result.half = apart;
      } catch (error) {
        result.error ??= `${scale === 1 ? '' : 'At half size: '}${messageOf(error)}`;
      }
    }
    out[kind] = result;
  }
  return out;
}

/** Destroys the worker's GPU device, as a GPU process that restarted loses it; why it was lost. */
async function loseDevice() {
  const device = await gpuDevice();
  device.destroy();
  const lost = await device.lost;
  return { reason: lost.reason, message: lost.message };
}

/**
 * G8 on the GPU engine alone: a few layers computed, the device lost, and
 * the same layers computed again on the new one the engine opens: whether
 * it is a new device, and how far each result is from the one before (0:
 * nothing kept on the old device is used).
 */
async function deviceLoss() {
  const kinds = ['exposure', 'blur', 'shape', 'curve'];
  const bitmap = pictureOf(384, 256);
  const compute = async () => {
    const made: Record<string, Float32Array> = {};
    for (const kind of kinds) {
      const gpu = await gpuFloats(kind, benchProps(kind), bitmap, 1);
      if (!gpu) throw new Error(`"${kind}" has no GPU renderer yet.`);
      made[kind] = gpu.data;
    }
    return made;
  };
  const before = await compute();
  const old = await gpuDevice();
  const { reason } = await loseDevice();
  const after = await compute();
  const fresh = await gpuDevice();
  return {
    reason,
    newDevice: fresh !== old,
    apart: Object.fromEntries(
      kinds.map((kind) => [kind, farthest(after[kind], before[kind])]),
    ),
  };
}

/** The adapter the engine's device is on: Metal's, or SwiftShader (a fallback that computes on the CPU). */
async function adapter() {
  const device = await gpuDevice();
  const info = (
    device as GPUDevice & {
      adapterInfo?: {
        vendor?: string;
        architecture?: string;
        description?: string;
        isFallbackAdapter?: boolean;
      };
    }
  ).adapterInfo;
  return {
    vendor: info?.vendor ?? '',
    architecture: info?.architecture ?? '',
    description: info?.description ?? '',
    fallback: info?.isFallbackAdapter ?? null,
    // What it was opened with: the adapter's own.
    limits: {
      maxTextureDimension2D: device.limits.maxTextureDimension2D,
      maxBufferSize: device.limits.maxBufferSize,
      maxStorageBufferBindingSize: device.limits.maxStorageBufferBindingSize,
    },
    timestamps: await navigator.gpu
      .requestAdapter()
      .then((of) => of?.features.has('timestamp-query') ?? false),
  };
}

/**
 * An open photo's result, as the pipeline computes it, against its steps
 * worked out exactly from its source (`exactSteps`), as they show: in
 * levels of 255, the farthest apart.
 */
async function sceneExact({ photoId }: { photoId: string }) {
  const photo = photos.get(photoId);
  if (!photo) throw new Error(`No photo "${photoId}" in the engine.`);
  const work = { live: () => !photo.dropped, status: () => {} };
  const device = await gpuDevice();
  const node = await pixelsAt(photo, photo.jobs.length - 1, work);
  const result = await reading([node.surface], () =>
    floatsOf(device, surfacePicture(node.surface)),
  );
  const source = await sourceOf(photo);
  const floats = await reading([source], () =>
    floatsOf(device, surfacePicture(source)),
  );
  const size = { width: source.width, height: source.height };
  const exact = await exactSteps(floats, photo.jobs, size);
  return { apart: shownApart(result, exact) };
}

const GATES: Record<string, (input: never) => Promise<unknown>> = {
  'golden-record': goldenRecord,
  'golden-check': goldenCheck,
  'pipeline-parity': pipelineParity,
  'scene-exact': sceneExact,
  'lose-device': loseDevice,
  'device-loss': deviceLoss,
  adapter,
  'extrude-map': extrudeMapGate,
  'extrude-tiles': extrudeTilesGate,
  'hdr-times': hdrTimes,
  'gpu-held': gpuHeld,
  'drag-times': dragTimes,
  ...LENS_GATES,
  ...MEMBRANE_GATES,
  ...RED_EYE_GATES,
  ...RANK_GATES,
  ...SPOT_GATES,
  ...PERFORMANCE_GATES,
};

/** Runs a release gate's hook by name (`GATES`) with its input. */
export function runGate(name: string, input: unknown): Promise<unknown> {
  const gate = GATES[name];
  if (!gate) throw new Error(`No gate "${name}".`);
  return gate(input as never);
}
