// Stand-ins for tests and the bench: what the face model would find, without
// the model or a real face; a printer's profile file. Not part of the app. It imports only the
// modules it needs: the engine's index pulls in the worker, which Node
// (Playwright) cannot load.
import { writeIcc } from '../src/color/icc-file';
import { CMYK_DEFAULT, cmykSpec } from '../src/color/ink';
import { rgbProfile } from '../src/color/profiles';
import { FACE_LANDMARKS } from '../src/layers/face/points';
import {
  FACE_LANDMARKER,
  MODEL_ITEMS,
  type ModelEntry,
} from '../src/models/catalog';
import { modelPath } from '../src/models/fetch';
import { PERSON_LANDMARKS } from '../src/selection/people';

/**
 * Our full-precision writers and readers: files in and out at 16 and 32
 * bits (G4); and wide-gamut files made in code (G9): a space's ICC profile
 * written and embedded, colors read through it into the working space.
 */
export { densityOf } from '../src/codecs/density';
export { encodeExr } from '../src/codecs/exr';
export { decodeExr } from '../src/codecs/exr-read';
export { type FloatPicture, linearIccOf } from '../src/codecs/float-picture';
export { type HeifInfo, heifInfoOf } from '../src/codecs/heif-file';
/** The profile a file in an RGB space embeds: what an export in it must carry. */
export { spaceProfile, withIcc } from '../src/codecs/icc-embed';
export { openedBytesOf } from '../src/codecs/opened-file';
export { decodePngFloat } from '../src/codecs/png-float';
export { encodePsd } from '../src/codecs/psd-file';
export { readPsdComposite, readPsdLayers } from '../src/codecs/psd-float';
export { decodeTiffFloat, encodeDeepTiff } from '../src/codecs/tiff';
export { writeIcc } from '../src/color/icc-file';
export { RGB_SPACES, type RgbSpaceId } from '../src/color/profiles';
export { toWorkingSpace } from '../src/color/working-space';
/** The curve a `prop.curve` channel's points draw: float64 references (G1). */
export { curveFunction } from '../src/core/color/curve';
/** Hue's float math and the HSL it shares with Color Balance: float64 references (G1). */
export {
  chromaAt,
  hclOf,
  hueColor,
  rgbOfHcl,
} from '../src/layers/hue/color';
/** What the text model says a letter by: its place in this, from 1. */
export { KOREAN_LETTERS } from '../src/reading/alphabet';
/** G3's goldens: an 8-bit result's fingerprint, kept as text, and how far another is from it. */
export {
  bytesHash,
  type Golden,
  type GoldenApart,
  goldenApart,
  goldenOf,
} from '../src/render/bench/golden';
/** Content-aware fill both ways, to hold the GPU's parallel fill to the sequential one's quality. */
export { inpaint } from '../src/retouch/patch-match';
export { inpaintParallel } from '../src/retouch/patch-match-parallel';

/** A face drawn as rings: centre and size as 0–1 of the photo; `closed`, its eyes shut. */
export type StandInFace = {
  x: number;
  y: number;
  size: number;
  closed?: boolean;
};

/** The 478 points MediaPipe gives for each face: an outline, eyes, mouth, brows and nostrils as rings. */
export function standInLandmarks(faces: StandInFace[]) {
  return faces.map(({ x, y, size, closed }) => {
    const a = size / 2;
    const lids = closed ? a * 0.005 : a * 0.08;
    const ring = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      count: number,
      start: number,
      round = Math.PI * 2,
    ) =>
      Array.from({ length: count }, (_, i) => {
        const t = start + (i / count) * round;
        return { x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry };
      });
    const kept = [
      ...ring(x, y, a, a * 1.3, 36, -Math.PI / 2),
      ...ring(x - a * 0.4, y - a * 0.4, a * 0.2, lids, 16, Math.PI),
      ...ring(x + a * 0.4, y - a * 0.4, a * 0.2, lids, 16, 0),
      // From one corner round the lower lip, as the model has them.
      ...ring(x, y + a * 0.65, a * 0.33, a * 0.1, 20, Math.PI, -Math.PI * 2),
      { x, y: y + a * 0.15 },
      ...ring(x - a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, Math.PI),
      ...ring(x + a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, 0),
      // One wing, along the foot of the nose to the other, and the tip.
      ...ring(
        x,
        y + a * 0.25,
        a * 0.12,
        a * 0.05,
        7,
        Math.PI,
        (-Math.PI * 7) / 6,
      ),
      { x, y: y + a * 0.15 },
    ];
    const all = Array.from({ length: 478 }, () => ({ x, y, z: 0 }));
    FACE_LANDMARKS.forEach((index, i) => {
      all[index] = { ...kept[i], z: 0 };
    });
    // Select People's points too: the inner lips, and each iris in its eye.
    const more = [
      ...ring(x, y + a * 0.65, a * 0.25, a * 0.06, 20, Math.PI),
      ...[x - a * 0.4, x + a * 0.4].flatMap((cx) => [
        { x: cx, y: y - a * 0.4 },
        ...ring(cx, y - a * 0.4, a * 0.07, a * 0.07, 4, 0),
      ]),
    ];
    PERSON_LANDMARKS.slice(-more.length).forEach((index, i) => {
      all[index] = { ...more[i], z: 0 };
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
 * strict as MediaPipe's: the build asked for must suit the worker. Its
 * person segmentation (Select People) finds round each face (`a` half its
 * size): face skin on its oval (a × 1.3a), hair round the top of it (an
 * oval 1.2a × 1.5a), a neck of body skin under it (0.4a to each side, down
 * to 1.6a) and clothes from there down (1.6a to each side); background
 * elsewhere; as sure of it as the model gets, which is 91.7% of what is
 * there and 1.7% of each of the others. Its pose landmarker finds `bodies` (each 33 points, x then
 * y, as `bodyAt` makes them).
 */
export const standInRuntime = (
  faces: StandInFace[],
  hold = 0,
  bodies: number[][] = [],
) => `
const faces = ${JSON.stringify(standInLandmarks(faces))};
const bodies = ${JSON.stringify(
  bodies.map((points) =>
    Array.from({ length: points.length / 2 }, (_, i) => ({
      x: points[i * 2],
      y: points[i * 2 + 1],
      z: 0,
      visibility: 1,
    })),
  ),
)};
const people = ${JSON.stringify(faces)};
const classAt = (px, py) => {
  for (const { x, y, size } of people) {
    const a = size / 2;
    const dx = px - x;
    const dy = py - y;
    if ((dx / a) ** 2 + (dy / (a * 1.3)) ** 2 <= 1) return 3;
    if (dy < 0 && (dx / (a * 1.2)) ** 2 + (dy / (a * 1.5)) ** 2 <= 1) return 1;
    if (Math.abs(dx) <= a * 0.4 && dy > 0 && dy <= a * 1.6) return 2;
    if (Math.abs(dx) <= a * 1.6 && dy > a * 1.6) return 4;
  }
  return 0;
};
export const ImageSegmenter = {
  async createFromOptions(_fileset, options) {
    if (!options.baseOptions.modelAssetBuffer.length) throw new Error('no model');
    return {
      segment: (image) => {
        const { width, height } = image;
        const planes = Array.from({ length: 6 }, () => new Float32Array(width * height).fill(1 / 60));
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            planes[classAt((x + 0.5) / width, (y + 0.5) / height)][y * width + x] = 11 / 12;
          }
        }
        return {
          confidenceMasks: planes.map((data) => ({
            width,
            height,
            getAsFloat32Array: () => data,
            close() {},
          })),
          close() {},
        };
      },
    };
  },
};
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
      // Of a picture's parts, looked at for small faces, it sees none: they
      // are squares drawn on a canvas.
      detect: (image) => {
        const { width, height } = image;
        if (image instanceof OffscreenCanvas && width === height) return { faceLandmarks: [] };
        const until = Date.now() + ${hold};
        while (Date.now() < until) {}
        return { faceLandmarks: faces };
      },
    };
  },
};
export const PoseLandmarker = {
  async createFromOptions(_fileset, options) {
    if (!options.baseOptions.modelAssetBuffer.length) throw new Error('no model');
    return { detect: () => ({ landmarks: bodies }) };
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

/** The models an item may run with, the one it uses first. */
export const itemModels = (item: string): readonly ModelEntry[] =>
  MODEL_ITEMS.find((each) => each.id === item)?.models ?? [];

/** Every model an item may run with, kept, so any device finds its own. */
export const keptItem = (item: string): KeptFile[] =>
  itemModels(item).flatMap(keptFiles);

/**
 * A printer's profile file, as a print shop would hand one over, made in
 * code: a CMYK press (a Custom CMYK setup with the dot gain and total ink
 * given) or an RGB inkjet paper (Adobe RGB's space as an output profile).
 */
export function printerProfileFile(
  printer:
    | { kind: 'cmyk'; name: string; dotGain: number; totalLimit: number }
    | { kind: 'rgb'; name: string },
): Uint8Array {
  if (printer.kind === 'rgb') {
    return writeIcc({
      ...rgbProfile('adobe-rgb').spec,
      deviceClass: 'prtr',
      name: printer.name,
    });
  }
  const { dotGain, totalLimit, name } = printer;
  return writeIcc({
    ...cmykSpec({ ...CMYK_DEFAULT, dotGain, totalLimit }),
    name,
  });
}

export { clippingPathOf } from '../src/codecs/path-resource';
export { readPsdPlanes } from '../src/codecs/psd-channels';
export {
  findLens,
  lensProfileFor,
  readLensDatabase,
} from '../src/core/lens-database';
export { type LensProfile, profileStretch } from '../src/core/lens-profile';
/**
 * Every layer's description, from its spec (shared with the worker, no
 * runtime): what a page carrying the engine's layers would say (the site's
 * bundle check).
 */
export { layerSpecs } from '../src/layers';
export { bodyAt } from './bodies';
export { type HeifTestFile, heifTestFile } from './heif';
export { EN_US_EXCEPTIONS, EN_US_PATTERNS } from './hyphenation';
export {
  LCP_50,
  LCP_FISHEYE,
  type LcpProfile,
  lcpFile,
} from './lcp';
export { LENSFUN_CONTAX } from './lensfun';
export { front, room, type Scene, sceneAt } from './scenes';
export { fastestOf, tenfoldBound } from './timing';
export { variableFontFile } from './variable-font';
