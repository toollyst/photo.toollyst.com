import { getLayerSpec } from '../layers';
import { readFontFilesWith, readLocalFontsWith } from '../layers/text/fonts';
import { setAsset } from './assets';
import { avifMade, connectAvif } from './avif-asks';
import { areaFile, bake } from './bake';
import { reading, scheduleSweep, setMemoryBudget, setScratch } from './cache';
import { setCanvasLimit } from './canvas';
import { DEFAULT_OUTPUT, encodePicture } from './encode';
import { encodeSvg } from './export/svg';
import { encodeVectorPdf } from './export/vector-pdf';
import {
  connectFiles,
  deflateOnFiles,
  filePorts,
  filesLost,
  inflateOnFiles,
  pixelBytesOf,
  pixelFileOfBytes,
  pixelFileOfFloats,
  warmAligners,
  windowStream,
} from './files';
import { copyOf, frameOf } from './frames';
import {
  gpuDevice,
  onDeviceLost,
  onDeviceNotice,
  onSteadyDevice,
} from './gpu/device';
import { measured } from './measure';
import { bandedMerges, holdMerge, releaseMerge } from './merge-hold';
import {
  connectModels,
  forgetSessions,
  modelPort,
  modelsLost,
} from './models/onnx';
import { openedPictureBytes, separatedFile } from './opened';
import type {
  EngineConfig,
  MeasuredPixels,
  SeparatedInk,
  WorkerMessage,
  WorkerRequest,
} from './protocol';
import { run } from './run';
import { openScratch, type Scratch } from './scratch';
import { previewScale, proxyOf } from './screen/previews';
import { drop, openPhoto } from './sources';
import {
  assets,
  changed,
  failureOf,
  isHdr,
  message,
  OtherFailed,
  type PhotoState,
  photos,
  replaceRuns,
  STALE,
  untilRead,
  waitingOn,
} from './state';
import { onDevice, pictureOf } from './surface';
import { tracePicture } from './trace';

/** The bench and parity checks, loaded only when a test or the bench asks. */
const bench = () => import('./bench/bench');
const gates = () => import('./bench/bench-gates');

/*
 * The render worker. It owns every photo's pixels on the GPU, in 32-bit
 * floats: the decoded source and the result of each step as a surface of
 * pictures (`surface.ts`), so steps chain without re-encoding.
 * A step's cache key (its chain) covers its layers and everything before it,
 * so a run only recomputes from the first step that actually changed.
 *
 * This file only answers messages. What it holds is `state.ts`; letting
 * pixels go under memory pressure, `cache.ts`; decoding, `sources.ts` and
 * `assets.ts`; computing steps, `pipeline.ts` (and `previews.ts` for large
 * photos); runs, `run.ts`; files, `export/`; baking and areas, `bake.ts`;
 * models, run in the model worker over a port, `onnx.ts`; pixel files,
 * written and read by the file workers over ports, and every other
 * Deflate on a file (the window's TIFFs, ZIPs and PDFs), `files.ts`; the
 * picture Image Trace looks at, `trace.ts` (the trace worker traces it).
 */

const scope = self as unknown as {
  postMessage(message: WorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

const post = (msg: WorkerMessage) => scope.postMessage(msg);
connectModels(post);
connectFiles(post);
connectAvif((msg, transfer) => scope.postMessage(msg, transfer));
// Told once when there is no GPU the engine can use: it runs on the
// software adapter, the same, slower.
onDeviceNotice((notice) => post({ type: 'notice', notice }));
// What the lost device held comes back as it is asked for: the window
// asks for its frames again.
onDeviceLost(() => post({ type: 'device-lost' }));
// Text in a font file the photo holds draws from its asset.
readFontFilesWith((assetId) => assets.get(assetId)?.blob ?? null);
// An installed font comes from the window, which reads the device.
const fontAsks = new Map<number, (blob: Blob | null) => void>();
const localFonts = new Map<string, Promise<Blob | null>>();
let nextFontAsk = 1;
readLocalFontsWith((name) => {
  let blob = localFonts.get(name);
  if (!blob) {
    blob = new Promise<Blob | null>((resolve) => {
      const id = nextFontAsk++;
      fontAsks.set(id, resolve);
      post({ type: 'font', id, name });
    });
    localFonts.set(name, blob);
    // One not there (yet) is asked for again next time.
    void blob.then((found) => {
      if (!found) localFonts.delete(name);
    });
  }
  return blob;
});

/**
 * Answers a request with what `work` gives, done again on a new device
 * when the GPU is lost while it runs (`onSteadyDevice`). `self`: the
 * photo it is asked of.
 */
async function reply(
  id: number,
  work: () => Promise<unknown>,
  handOver: (value: unknown) => Transferable[] = (value) =>
    value instanceof ImageBitmap ? [value] : [],
  self?: PhotoState,
) {
  try {
    // Reading a photo between results: asked again once its run ends.
    const value = await untilRead(() => onSteadyDevice(work), { self });
    scope.postMessage({ type: 'reply', id, value }, handOver(value));
  } catch (error) {
    scope.postMessage({ type: 'reply', id, error: message(error) });
  }
}

/** The disk's scratch, opened (and emptied) once, the first time the window gives its folder. */
let scratch: Promise<Scratch | null> | null = null;

function startScratch(config: EngineConfig['scratch']) {
  if (!config) return;
  if (scratch) {
    void scratch.then((open) => open?.setRoom(config.room));
    return;
  }
  scratch = openScratch(config.folder, config.room).then(
    (open) => {
      setScratch(open);
      return open;
    },
    // A folder the worker can't use: pixels past the budget are let go.
    () => null,
  );
}

/**
 * Answers a request of photo `photoId` (`reply`): what meets a photo
 * between results waits for that photo's run, or for this one's next. Its
 * steps changed under it (`STALE`: a run of new ones began) is the same:
 * it waits for that run, then asks again.
 */
const replyOf = (
  photoId: string,
  id: number,
  work: () => Promise<unknown>,
  handOver?: (value: unknown) => Transferable[],
) => {
  const self = photos.get(photoId);
  return reply(
    id,
    () =>
      work().catch((error) => {
        throw error === STALE ? waitingOn(self) : error;
      }),
    handOver,
    self,
  );
};

function photoFor(photoId: string): PhotoState {
  const photo = photos.get(photoId);
  if (!photo) throw new Error('This photo is not open.');
  return photo;
}

scope.onmessage = ({ data }) => {
  switch (data.type) {
    case 'config':
      setCanvasLimit(data.config.canvas);
      setMemoryBudget(data.config.memory);
      startScratch(data.config.scratch);
      // The device opens now, not when the first photo waits on it; a
      // device that can't open is said by what asks for it.
      gpuDevice().catch(() => undefined);
      break;
    case 'open': {
      const info = openPhoto(
        data.photoId,
        data.blob,
        data.bits,
        data.from,
        data.hdr,
      );
      // A large photo's smaller copy made while its source is up, for the
      // previews that read it.
      info
        .then(() => {
          const photo = photos.get(data.photoId);
          if (photo && !photo.dropped && previewScale(photo) < 1) {
            return proxyOf(photo);
          }
        })
        .then(scheduleSweep, () => undefined);
      if (data.id !== undefined) void reply(data.id, () => info);
      break;
    }
    case 'run': {
      const photo = photos.get(data.photoId);
      if (!photo) break;
      photo.revision = data.revision;
      photo.pending = (photo.pending ?? 0) + 1;
      if (data.keep) photo.keep = true;
      // Its last run's failure is no answer for what reads it while this
      // one waits its turn.
      photo.failed = null;
      photo.wake?.();
      // What waits on it asks again: its run in progress, wanted no more,
      // ends (a run of it waits for this one).
      changed(photo);
      // The run in progress lets go; what it computes that this one still
      // wants carries on for it (`run.ts`).
      replaceRuns(photo);
      const { photoId, revision, steps, settle = 0, preview = true } = data;
      // A layer that lines photos up: the file workers ready before it runs.
      if (
        steps.some((step) =>
          step.layers.some((layer) => getLayerSpec(layer.kind)?.linesUp),
        )
      ) {
        warmAligners();
      }
      // Reading a photo between results, it runs again once something
      // changed (that photo's run ended), unless a new run replaced it.
      photo.queue = photo.queue
        .then(() =>
          untilRead(
            () =>
              onSteadyDevice(() =>
                run(photoId, photo, revision, steps, settle, post, preview),
              ),
            {
              still: () => photo.revision === revision && !photo.dropped,
              self: photo,
              own: 1,
            },
          ),
        )
        .catch((error) => {
          if (error === STALE) return;
          if (photo.revision !== revision) return;
          photo.failed = failureOf(error, photoId);
          scope.postMessage({
            type: 'failed',
            photoId,
            revision,
            error: message(error),
            ...(error instanceof OtherFailed ? { read: error.failure } : {}),
          });
        })
        .finally(() => {
          photo.pending = (photo.pending ?? 1) - 1;
          scheduleSweep();
          // Runs and asks waiting on this photo ask again.
          changed(photo);
        });
      break;
    }
    case 'frame':
      void replyOf(data.photoId, data.id, async () => {
        const photo = photoFor(data.photoId);
        const surface = await frameOf(photo, data.key, data.preview);
        return reading([surface], () =>
          copyOf(
            surface,
            data.maxSide,
            isHdr(photo) ? (data.hdr ? 'past' : 'pressed') : 'cut',
          ),
        );
      });
      break;
    case 'export':
      void replyOf(data.photoId, data.id, async () => {
        const photo = photoFor(data.photoId);
        const surface = await frameOf(photo, data.key);
        const device = await gpuDevice();
        onDevice(surface, device);
        return reading([surface], async () => {
          const encoded = await encodePicture(
            device,
            pictureOf(surface),
            { ...DEFAULT_OUTPUT, format: data.format, quality: data.quality },
            photo.sourceType,
            photo.sourceBits,
            isHdr(photo),
          );
          return encoded.blob;
        });
      });
      break;
    case 'svg':
      void replyOf(data.photoId, data.id, async () => {
        const photo = photoFor(data.photoId);
        // After the run in progress, so the file has the latest edits.
        await photo.queue;
        return encodeSvg(photo);
      });
      break;
    case 'vector-pdf':
      void replyOf(data.photoId, data.id, async () => {
        const photo = photoFor(data.photoId);
        await photo.queue;
        return encodeVectorPdf(photo, data.pdfx, data.ppi);
      });
      break;
    case 'asset':
      setAsset(data.assetId, data.blob);
      scheduleSweep();
      break;
    case 'bake':
      void replyOf(data.photoId, data.id, async () => {
        const photo = photoFor(data.photoId);
        // After the run in progress, so its pixels can be used.
        await photo.queue;
        return bake(photo, data.under, data.draw, data.clear, data.area);
      });
      break;
    case 'area':
      void replyOf(data.photoId, data.id, async () => {
        const photo = photoFor(data.photoId);
        // After the run in progress, so its pixels can be used.
        await photo.queue;
        return areaFile(photo, data.area);
      });
      break;
    case 'read-pixel-file':
      void reply(
        data.id,
        () => pixelBytesOf(data.file),
        (value) => [(value as { data: Uint8ClampedArray }).data.buffer],
      );
      break;
    case 'write-pixel-file':
      void reply(data.id, () =>
        pixelFileOfBytes(data.width, data.height, data.samples, data.data),
      );
      break;
    case 'write-float-file':
      void reply(data.id, () => pixelFileOfFloats(data));
      break;
    case 'inflate':
      void reply(data.id, () =>
        inflateOnFiles(data.file, { raw: data.raw, most: data.most }),
      );
      break;
    case 'deflate':
      void reply(
        data.id,
        () => deflateOnFiles(data.bytes),
        (value) => [(value as Uint8Array).buffer],
      );
      break;
    case 'deflate-stream':
      void reply(
        data.id,
        () => windowStream(data.key, data.step),
        (value) => (value ? [(value as Uint8Array).buffer] : []),
      );
      break;
    case 'decode-picture':
      void reply(
        data.id,
        () => openedPictureBytes(data.file),
        (value) => [(value as { data: Uint8ClampedArray }).data.buffer],
      );
      break;
    case 'measure':
      void replyOf(
        data.photoId,
        data.id,
        async () => {
          const photo = photoFor(data.photoId);
          // After the run in progress, so it is the latest result.
          await photo.queue;
          return measured(data.photoId, data.parts);
        },
        (value) =>
          (value as MeasuredPixels).parts.map(
            ({ data: floats }) => floats.buffer,
          ),
      );
      break;
    case 'separate':
      void reply(
        data.id,
        () => separatedFile(data.file, data.settings, data.flat),
        (value) => {
          const { ink, alpha } = value as SeparatedInk;
          return [ink.buffer, alpha.buffer];
        },
      );
      break;
    case 'model-port':
      modelPort(data.port);
      break;
    case 'models-lost':
      modelsLost();
      break;
    case 'file-ports':
      filePorts(data.ports);
      break;
    case 'files-lost':
      filesLost();
      break;
    case 'forget-model':
      forgetSessions(data.item);
      break;
    case 'trace-picture':
      void replyOf(
        data.photoId,
        data.id,
        async () => {
          const photo = photoFor(data.photoId);
          // After the run in progress, so its pixels can be used.
          await photo.queue;
          return tracePicture(photo, data.job, (message) =>
            scope.postMessage({ type: 'progress', id: data.id, message }),
          );
        },
        (value) => [(value as { data: Uint8ClampedArray }).data.buffer],
      );
      break;
    case 'avif':
      avifMade(data.id, data.file, data.error);
      break;
    case 'font':
      fontAsks.get(data.id)?.(data.blob);
      fontAsks.delete(data.id);
      break;
    case 'flush':
      photos.get(data.photoId)?.wake?.();
      break;
    case 'bench':
      void reply(data.id, async () =>
        (await bench()).benchLayer(
          data.kind,
          data.width,
          data.height,
          data.runs,
          data.engine,
        ),
      );
      break;
    case 'parity':
      void reply(data.id, async () =>
        (await bench()).parityLayer(data.kind, data.width, data.height),
      );
      break;
    case 'parity-part':
      void reply(data.id, async () =>
        (await bench()).parityPart(data.part, data.width, data.height),
      );
      break;
    case 'gate':
      void reply(data.id, async () =>
        (await gates()).runGate(data.gate, data.input),
      );
      break;
    case 'hold-merge':
      void reply(data.id, holdMerge);
      break;
    case 'banded-merges':
      void reply(data.id, async () => bandedMerges());
      break;
    case 'release-merge':
      releaseMerge();
      break;
    case 'drop': {
      const photo = photos.get(data.photoId);
      photos.delete(data.photoId);
      if (photo) {
        drop(photo);
        // What waits on it asks again, and finds it closed.
        changed(photo);
      }
      break;
    }
  }
};
