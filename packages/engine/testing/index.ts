// Stand-ins for tests and the bench: what the face model would find, without
// the model or a real face. Not part of the app. It imports only the
// modules it needs: the engine's index pulls in the worker, which Node
// (Playwright) cannot load.
import { FACE_LANDMARKS } from '../src/layers/face/points';
import {
  FACE_LANDMARKER,
  MODEL_ITEMS,
  type ModelEntry,
} from '../src/models/catalog';
import { modelPath } from '../src/models/fetch';

/** A face drawn as rings: centre and size as 0–1 of the photo. */
export type StandInFace = { x: number; y: number; size: number };

/** The 478 points MediaPipe gives for each face: an outline, eyes, mouth, brows and nostrils as rings. */
export function standInLandmarks(faces: StandInFace[]) {
  return faces.map(({ x, y, size }) => {
    const a = size / 2;
    const ring = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      count: number,
      start: number,
    ) =>
      Array.from({ length: count }, (_, i) => {
        const t = start + (i / count) * Math.PI * 2;
        return { x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry };
      });
    const kept = [
      ...ring(x, y, a, a * 1.3, 36, -Math.PI / 2),
      ...ring(x - a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, Math.PI),
      ...ring(x + a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, 0),
      ...ring(x, y + a * 0.65, a * 0.33, a * 0.1, 20, Math.PI),
      { x, y: y + a * 0.15 },
      ...ring(x - a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, Math.PI),
      ...ring(x + a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, 0),
      ...ring(x, y + a * 0.25, a * 0.12, a * 0.05, 8, Math.PI),
    ];
    const all = Array.from({ length: 478 }, () => ({ x, y, z: 0 }));
    FACE_LANDMARKS.forEach((index, i) => {
      all[index] = { ...kept[i], z: 0 };
    });
    return all;
  });
}

/** Glob of the MediaPipe runtime's URLs, to answer with `standInRuntime`. */
export const FACE_RUNTIME_URLS =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@*/**';

/**
 * The MediaPipe runtime as a module that finds these faces in any picture;
 * each look holds its thread `hold` ms, as the model does. Its loader is as
 * strict as MediaPipe's: the build asked for must suit the worker.
 */
export const standInRuntime = (faces: StandInFace[], hold = 0) => `
const faces = ${JSON.stringify(standInLandmarks(faces))};
export const FilesetResolver = {
  // As MediaPipe: its module build loads only in a module worker, its
  // classic one only where importScripts works (a classic worker).
  async forVisionTasks(_base, useModule) {
    let classic = true;
    try { importScripts(); } catch { classic = false; }
    if (Boolean(useModule) === classic) {
      throw new Error("Failed to execute 'importScripts' on 'WorkerGlobalScope': the runtime's " + (useModule ? 'module' : 'classic') + ' build failed to load.');
    }
    return {};
  },
};
export const FaceLandmarker = {
  async createFromOptions(_fileset, options) {
    if (!options.baseOptions.modelAssetBuffer.length) throw new Error('no model');
    return {
      detect: () => {
        const until = Date.now() + ${hold};
        while (Date.now() < until) {}
        return { faceLandmarks: faces };
      },
    };
  },
};`;

/** A model file as kept on the device: its folders, then the file, and its size. */
/** A model file as kept on the device, and the model it is (`model`, its id). */
export type KeptFile = { path: string[]; bytes: number; model: string };

/**
 * Where a model's files are kept: a file of zeros that size stands in for
 * one downloaded (only the size is checked when read). A stand-in runtime
 * may write the model's id at its start to know which model it was given;
 * a model of several files (a graph per scale) is `<id>#<file>`.
 */
export const keptFiles = (model: ModelEntry): KeptFile[] =>
  model.files.map((file, index) => ({
    path: modelPath(model, file).split('/'),
    bytes: file.bytes,
    model: model.files.length > 1 ? `${model.id}#${index}` : model.id,
  }));

/** The face model's file as kept on the device. */
export const keptFaceModel = keptFiles(FACE_LANDMARKER)[0];

/** Every model an item may run with, kept, so any device finds its own. */
export const keptItem = (item: string): KeptFile[] =>
  (MODEL_ITEMS.find((each) => each.id === item)?.models ?? []).flatMap(
    keptFiles,
  );
