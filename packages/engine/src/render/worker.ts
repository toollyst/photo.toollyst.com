import { readFontFilesWith, readLocalFontsWith } from '../layers/text/fonts';
import type { AreaAnswer } from '../selection/answers';
import { assetFile, setAsset } from './assets';
import { areaFile, areaMeasured, areaRubbed, bake, paint } from './bake';
import { reading, scheduleSweep, setMemoryBudget, useScratch } from './cache';
import { setCanvasLimit } from './canvas';
import { brought, connectElsewhere, noteElsewhere } from './elsewhere';
import { DEFAULT_OUTPUT, encodeBitmap } from './encode';
import { encodeSvg } from './export/svg';
import { encodeVectorPdf } from './export/vector-pdf';
import {
  connectFiles,
  deflateOnFiles,
  filePorts,
  filesLost,
  inflateOnFiles,
  openedFileBytes,
  pixelBytesOf,
  pixelFileOfBytes,
  pixelFileOfFloats,
  psdLayerPixels,
} from './files';
import { findSource } from './find-source';
import { copyOf, frameOf } from './frames';
import { countedPicture } from './histogram';
import { openMade, readShots } from './made';
import {
  areaBytes,
  areaEdgeBytes,
  edgeBuffers,
  leaveArea,
} from './mask/area-bytes';
import { holdElsewhere } from './memory-budget';
import { connectMerging, mergePorts, mergingLost } from './merging';
import { areaAnswer, handedOver } from './models/answers';
import { givePicture, pictureFile } from './models/model-pictures';
import {
  connectModels,
  forgetSessions,
  modelPort,
  modelsLost,
} from './models/onnx';
import { inkAt, inksOf, onPress, separated } from './press/press';
import {
  leaveProof,
  makeProof,
  proofAt,
  proofFile,
  readProof,
  showProof,
} from './press/spot-proof';
import type {
  CountReport,
  EngineConfig,
  MaskBytes,
  Painted,
  PartPicture,
  ProofFile,
  PsdLayerBytes,
  Separated,
  StepJob,
  WorkerMessage,
  WorkerRequest,
} from './protocol';
import { run } from './run';
import { openScratch, type Scratch } from './scratch';
import { drawnOn } from './screen/drawn';
import { pictureTaken } from './screen/first-picture';
import { lookOf } from './screen/look';
import { lookPart } from './screen/part';
import { noteSeen } from './screen/screen';
import { inFull } from './screen/steps-sent';
import { through } from './screen/through';
import { drop, openPhoto } from './sources';
import { message, type PhotoState, photos, replaceRuns, STALE } from './state';
import { tracePicture } from './trace';

/** The bench and parity checks, loaded only when a test or the bench asks. */
const bench = () => import('./bench/bench');
const gates = () => import('./bench/bench-gates');

/*
 * The render worker. It owns every photo's pixels: the decoded source and the
 * result of each step as an ImageBitmap, so steps chain without re-encoding.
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
 * histogram, `histogram.ts`; the photo with other steps than it has,
 * `look.ts`; what photos are merged into, worked out by the merge workers,
 * `merging.ts`; what is on the screen at 100 % in the photo's own pixels,
 * `part.ts`; the picture Image Trace looks at, `trace.ts` (the trace worker traces it).
 */

const scope = self as unknown as {
  postMessage(message: WorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

const post = (msg: WorkerMessage, transfer: Transferable[] = []) =>
  scope.postMessage(msg, transfer);
connectModels(post);
connectFiles(post);
connectMerging(post);
// Text in a font file the photo holds draws from its asset.
readFontFilesWith(assetFile);
connectElsewhere((id, kind, key) => post({ type: 'bring', id, kind, key }));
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

async function reply(
  id: number,
  work: () => Promise<unknown>,
  handOver: (value: unknown) => Transferable[] = (value) =>
    value instanceof ImageBitmap ? [value] : [],
) {
  try {
    const value = await work();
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
      useScratch(open);
      return open;
    },
    // A folder the worker can't use: pixels past the budget are let go.
    () => null,
  );
}

/** Pictures of the photo with other steps that are still waited for, by request. */
const looks = new Set<number>();
/** The steps of each photo's last run, as the window sent them (`steps-sent.ts`). */
const sent = new Map<string, StepJob[]>();

/** Draws one, which hears whether it still is. */
async function waitedFor<T>(
  id: number,
  draw: (wanted: () => boolean) => Promise<T>,
): Promise<T> {
  looks.add(id);
  try {
    return await draw(() => looks.has(id));
  } finally {
    looks.delete(id);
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
      setMemoryBudget(data.config.memory);
      startScratch(data.config.scratch);
      break;
    case 'open': {
      const info = openPhoto(data.photoId, data.blob);
      info.then(scheduleSweep, () => undefined);
      const { photoId } = data;
      photoFor(photoId).told = (answer) =>
        scope.postMessage({ type: 'asked', photoId, answer });
      if (data.id !== undefined) void reply(data.id, () => info);
      break;
    }
    case 'open-made':
      void reply(data.id, () =>
        openMade(
          data.photoId,
          photoFor(data.from),
          data.steps,
          data.known,
          data.how,
          (how) => scope.postMessage({ type: 'progress', id: data.id, ...how }),
        ),
      );
      break;
    case 'read-shots':
      void reply(data.id, () => readShots(data.ids, data.stops));
      break;
    case 'run': {
      const steps = inFull(data.steps, sent.get(data.photoId));
      sent.set(data.photoId, steps);
      const photo = photos.get(data.photoId);
      if (!photo) break;
      photo.revision = data.revision;
      photo.wake?.();
      // The run in progress lets go; what it computes that this one still
      // wants carries on for it (`run.ts`).
      replaceRuns(photo);
      const { photoId, revision, settle = 0, preview = true } = data;
      const { known, pieces } = data;
      photo.queue = photo.queue
        .then(() =>
          run(photoId, photo, revision, steps, settle, post, {
            preview,
            pieces,
            known,
          }),
        )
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
        const copy = await reading([bitmap], () =>
          copyOf(bitmap, data.maxSide, data.part),
        );
        const seen = data.through ? await through(copy, data.through) : copy;
        if (data.preview) pictureTaken(photo);
        return seen;
      });
      break;
    case 'drawn':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        await photo.queue;
        const bitmap = await frameOf(photo, data.key);
        return reading([bitmap], async () => drawnOn(bitmap));
      });
      break;
    case 'press':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        await photo.queue;
        const bitmap = await frameOf(photo, data.key);
        return reading([bitmap], () => onPress(bitmap, data));
      });
      break;
    case 'inks':
      void reply(data.id, () => inksOf(data.view, data.colors));
      break;
    case 'ink-at':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        const bitmap = await frameOf(photo, data.key, true);
        return reading([bitmap], () => inkAt(bitmap, data.view, data.at));
      });
      break;
    case 'proof':
      void reply(data.id, () =>
        waitedFor(data.id, (wanted) =>
          makeProof(data.key, photoFor(data.photoId), data.steps, data.spots, {
            ...data.ask,
            wanted,
          }),
        ),
      );
      break;
    case 'proof-show':
      void reply(data.id, () => showProof(data.key, data.ask));
      break;
    case 'proof-read':
      void reply(data.id, () => readProof(data.key, data.ask));
      break;
    case 'proof-at':
      void reply(data.id, () => proofAt(data.key, data.view, data.at));
      break;
    case 'proof-file':
      void reply(
        data.id,
        () => proofFile(data.key, data.size),
        (made) => (made as ProofFile).amounts.map(({ buffer }) => buffer),
      );
      break;
    case 'proof-leave':
      leaveProof(data.key);
      break;
    case 'separate':
      void reply(
        data.id,
        () => separated(data.view, data.picture, data.flat),
        (value) => {
          const { ink, alpha, icc } = value as Separated;
          return [ink.buffer, alpha.buffer, icc.buffer];
        },
      );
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
    case 'vector-pdf':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        await photo.queue;
        return encodeVectorPdf(
          photo,
          data.pdfx,
          data.ppi,
          data.inks,
          data.trap,
        );
      });
      break;
    case 'asset':
      setAsset(data.assetId, data.blob, data.held);
      scheduleSweep();
      break;
    case 'elsewhere':
      noteElsewhere(data.kind, data.keys, data.there);
      break;
    case 'brought':
      brought(data.id);
      break;
    case 'bake':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        // After the run in progress, so its pixels can be used.
        await photo.queue;
        return bake(photo, data);
      });
      break;
    case 'paint':
      void reply(
        data.id,
        async () => {
          const photo = photoFor(data.photoId);
          await photo.queue;
          return paint(photo, data, data.to);
        },
        (made) => (made ? [(made as Painted).picture] : []),
      );
      break;
    case 'area':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        // After the run in progress, so its pixels can be used.
        await photo.queue;
        return areaFile(photo, data.area, data.keep);
      });
      break;
    case 'area-measure':
      void reply(data.id, async () => {
        const photo = photoFor(data.photoId);
        await photo.queue;
        return areaMeasured(photo, data.area, data.lines);
      });
      break;
    case 'area-mask':
      void reply(
        data.id,
        async () => {
          const photo = photoFor(data.photoId);
          await photo.queue;
          return areaBytes(photo, data.area, data, (found, of) =>
            scope.postMessage({
              type: 'progress',
              id: data.id,
              message: `${found}/${of}`,
            }),
          );
        },
        (value) => [(value as MaskBytes).data.buffer],
      );
      break;
    case 'area-leave':
      leaveArea(data.photoId, data.of);
      break;
    case 'area-rubbed':
      areaRubbed(photoFor(data.photoId), data.area, data.came);
      break;
    case 'area-edge':
      void reply(
        data.id,
        async () => {
          const photo = photoFor(data.photoId);
          await photo.queue;
          return areaEdgeBytes(photo, data.area, data.known);
        },
        edgeBuffers,
      );
      break;
    case 'answer':
      void reply(
        data.id,
        async () => {
          const photo = photoFor(data.photoId);
          await photo.queue;
          return areaAnswer(photo, data.job, data.passing, (message) =>
            scope.postMessage({ type: 'progress', id: data.id, message }),
          );
        },
        (value) => handedOver(value as AreaAnswer),
      );
      break;
    case 'selection-held':
      // The one on the screen: nothing of it is idle.
      holdElsewhere('selection', { bytes: data.bytes, idle: 0 }, () => {});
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
    case 'decode-picture':
      void reply(
        data.id,
        () => openedFileBytes(data.file),
        (value) => [(value as { data: Uint8ClampedArray }).data.buffer],
      );
      break;
    case 'psd-layers':
      void reply(
        data.id,
        () => psdLayerPixels(data.file),
        (value) =>
          (value as (PsdLayerBytes | null)[]).flatMap((layer) =>
            layer ? [layer.data.buffer] : [],
          ),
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
    case 'merge-ports':
      mergePorts(data.ports);
      break;
    case 'merging-lost':
      mergingLost();
      break;
    case 'forget-model':
      forgetSessions(data.item);
      break;
    case 'count':
      void reply(
        data.id,
        async () => countedPicture(photoFor(data.photoId), data.ask),
        (value) => {
          const { marks, scope } = value as CountReport;
          return [...(marks ? [marks] : []), ...(scope ? [scope.picture] : [])];
        },
      );
      break;
    case 'look':
      void reply(data.id, () =>
        waitedFor(data.id, (wanted) =>
          lookOf(photoFor(data.photoId), data.steps, { ...data.ask, wanted }),
        ),
      );
      break;
    case 'look-part':
      void reply(
        data.id,
        () =>
          waitedFor(data.id, (wanted) =>
            lookPart(photoFor(data.photoId), data.steps, data.seen, {
              ...data.ask,
              wanted,
            }),
          ),
        (part) => (part ? [(part as PartPicture).picture] : []),
      );
      break;
    case 'look-leave':
      looks.delete(data.id);
      break;
    case 'find-source':
      void reply(data.id, () => findSource(photoFor(data.photoId), data.ask));
      break;
    case 'trace-picture':
      void reply(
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
    case 'font':
      fontAsks.get(data.id)?.(data.blob);
      fontAsks.delete(data.id);
      break;
    case 'seen': {
      const photo = photos.get(data.photoId);
      if (!photo) break;
      noteSeen(photo, data.seen);
      break;
    }
    case 'known': {
      const photo = photos.get(data.photoId);
      if (photo) photo.known ??= data.known;
      break;
    }
    case 'give-pictures': {
      const photo = photos.get(data.photoId);
      if (!photo) break;
      for (const [key, file] of Object.entries(data.files)) {
        givePicture(key, file, photo);
      }
      break;
    }
    case 'picture-file':
      void reply(data.id, () => pictureFile(data.key, data.most));
      break;
    case 'flush': {
      const photo = photos.get(data.photoId);
      if (!photo) break;
      photo.hurried = photo.revision;
      photo.wake?.();
      break;
    }
    case 'halt': {
      const photo = photos.get(data.photoId);
      if (!photo) break;
      photo.revision = data.revision;
      photo.wake?.();
      replaceRuns(photo);
      break;
    }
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
    case 'drop': {
      const photo = photos.get(data.photoId);
      photos.delete(data.photoId);
      sent.delete(data.photoId);
      if (photo) drop(photo);
      break;
    }
  }
};
