// Edits that need the window first (docs/solid-audit.md, D): paper.js to
// combine outlines, a font's files for letters, the render worker to draw
// pixels. A flow reads the document, asks the window's ports for what it
// needs, and gives back the pure edit to make of the document as it is by
// then. The editor's store commits it; the agent's tools hand it to the
// window. Written once, for both.

import {
  type AreaJob,
  type Brush,
  encodeTip,
  isOutlineProblem,
  type OutlineProblem,
  type Paper,
  type PathOp,
  type Person,
  type PlaneEdges,
  type Rect,
  type Size,
  type TextOutline,
  type TraceJob,
  type TraceSettings,
  tipFromPixels,
} from '@photo/engine';

import {
  type AreaFill,
  areaFillFor,
  areaMaskFor,
  type Combine,
  copyArea,
  copyPlan,
  definePattern,
  eraseInArea,
  erasePlan,
  fillArea,
  maskWithArea,
  patternPlan,
  type StrokeLocation,
  strokeBand,
} from './area';
import {
  type Bake,
  type Baked,
  type BakePlan,
  bakeLayers,
  bakePlan,
} from './bake';
import { brushTipRender, saveBrush } from './brushes';
import type { PhotoDocument } from './document';
import type { Edit } from './edit';
import {
  convertToPath,
  isShapeStep,
  replaceWithPath,
  shapeOutlines,
} from './paths';
import { contentAwareFill, type PatchMode, patchArea } from './retouch';
import { convertTextToPath, pathFits, textStepProps } from './text-path';

/** What the window does for an edit of one photo: the work outside a pure function. */
export type PhotoPorts = {
  /** The picture the layers draw on, in pixels. */
  frame: Size;
  /** Outlines (pixels) combined into one, on their curves (paper.js). */
  combine: Combine;
  /**
   * paper.js itself, loaded when first needed, for the path operations
   * that work on the curves (outline stroke, offset, simplify, Pathfinder).
   */
  paper(): Promise<Paper>;
  /** Letters of text (its props) as outlines laid out in `frame`, its font's files loaded. */
  outlineText(
    props: Record<string, unknown>,
    frame: Size,
  ): Promise<TextOutline | OutlineProblem>;
  /** Draws a bake's plan into pixels kept as an asset; null when they draw nothing. */
  bake(plan: BakePlan): Promise<Baked | null>;
  /** Draws an area (`areaJob`) as a mask kept as an asset; null when it is empty. */
  maskAsset(job: AreaJob): Promise<string | null>;
  /** The box (0–1 of the picture) round all an area (`areaJob`) covers; null when it covers nothing. */
  areaBounds(job: AreaJob): Promise<Rect | null>;
  /**
   * The faces on the picture the layers draw on (under every layer), found by
   * the face model on the device: each face's kept points (`facePoints`, 0–1).
   * `'photo'`: on the photo as opened instead, before its crops and resizes.
   */
  faces(on?: 'photo'): Promise<number[][]>;
  /**
   * The bodies on the picture the layers draw on (under every layer), found
   * by the pose model on the device: each body's 33 points (0–1).
   */
  bodies(): Promise<number[][]>;
  /**
   * The people on the picture the layers draw on (under every layer), found
   * by the people and face models on the device, left to right as Select
   * People numbers them: each one's box (0–1).
   */
  people(): Promise<Person[]>;
  /**
   * A picture (`job`: what shows, or a layer alone) traced into vector
   * shapes: an SVG file's text, in pixels of the copy traced.
   */
  trace(job: TraceJob, settings: TraceSettings): Promise<string>;
  /**
   * A version of this photo's document (`document`: its steps and groups)
   * drawn apart from the photo, nothing about it changed, as a small copy
   * `longestSide` pixels on its long side: RGBA bytes to measure.
   */
  pixels(
    document: Pick<PhotoDocument, 'steps' | 'groups'>,
    longestSide: number,
  ): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
  /** RGBA bytes worked out here kept as an asset (a PNG); its id. */
  keep(picture: {
    width: number;
    height: number;
    data: Uint8ClampedArray;
  }): Promise<string>;
  /**
   * Generative Fill by the device's model: the picture `under` shows,
   * changed by `prompt` where `mask` is (around it, in a part the window
   * picks; `box`: this part), or made from the words alone over the whole
   * picture without one. The variations as assets of the part they cover.
   */
  generate?(job: GenerateJob): Promise<GenerateMade | FlowProblem>;
  /**
   * The camera data (linear pixels) of the RAW file the photo was opened
   * from, kept as an asset; null when it wasn't a RAW this device can read.
   */
  cameraData?(): Promise<string | null>;
};

/** What the window is asked to generate. */
export type GenerateJob = {
  prompt: string;
  /** Variations, 1–4. */
  count: number;
  seed: number;
  /** Where to make something new; null: the whole picture, from the words alone. */
  mask: AreaJob | null;
  /** What shows under it: the document the model is shown. */
  under: Pick<PhotoDocument, 'steps' | 'groups'>;
  /** The part (0–1 of the picture) to show it, when it is already set. */
  box?: Rect | null;
  /** Open photos (ids) shown to the model as they are now, for what is made to follow. */
  references?: readonly string[];
};

/** What the window made: the part (0–1 of the picture) and its variations (assets). */
export type GenerateMade = { box: Rect; variants: string[] };

/** Why a flow has nothing to give. */
export type FlowProblem =
  /** There is nothing it works on: no selection, not a shape or text, nothing to bake. */
  | { problem: 'nothing' }
  /** Combining takes two or more shapes; `count` are. */
  | { problem: 'too-few'; count: number }
  /** What the window made is empty: nothing left of shapes, nothing drawn. */
  | { problem: 'empty' }
  /** More letters than one path holds. */
  | { problem: 'too-long' }
  /** There is no face number so-and-so: `count` faces were found. */
  | { problem: 'no-face'; count: number }
  /** There is no body number so-and-so: `count` bodies were found. */
  | { problem: 'no-body'; count: number }
  /** Crops, resizes or turns besides the one the edit sets: undo or hide them first. */
  | { problem: 'reframed' }
  /** A trace with more points than the layers hold well: fewer colors would do. */
  | { problem: 'too-detailed'; points: number }
  /** Camera RAW needs a photo opened from a camera RAW file. */
  | { problem: 'not-raw' }
  /** Generating needs the app that runs the model (the desktop app). */
  | { problem: 'no-generator' }
  /** Generating needs its model on the device: download it first. */
  | { problem: 'no-model' }
  /** The text's letters can't be outlines. */
  | OutlineProblem;

/**
 * What a flow worked out: the edit to make of the document as it is when
 * it is committed (the window's work done meanwhile), and the assets kept
 * for it, to let go of when the edit does not happen.
 */
export type Prepared<R> = {
  make: (now: PhotoDocument, others: string[]) => Edit<R> | null;
  assets: string[];
};

export type Flow<R> = Prepared<R> | FlowProblem;

export const isFlowProblem = <R>(flow: Flow<R>): flow is FlowProblem =>
  'problem' in flow;

const prepared = <R>(
  make: Prepared<R>['make'],
  assets: (string | null | undefined)[] = [],
): Prepared<R> => ({
  make,
  assets: assets.filter((id): id is string => !!id),
});

/**
 * Combine shapes (Illustrator's Pathfinder): two or more filled shapes and
 * paths among `ids` into one path in the bottom one's place and style.
 */
export async function combineFlow(
  photo: PhotoDocument,
  ids: readonly string[],
  op: PathOp,
  ports: Pick<PhotoPorts, 'frame' | 'combine'>,
): Promise<Flow<string>> {
  const { frame } = ports;
  const { stepIds, outlines } = shapeOutlines(photo, ids, frame);
  if (stepIds.length < 2) return { problem: 'too-few', count: stepIds.length };
  const path = await ports.combine(op, outlines);
  if (!path.length) return { problem: 'empty' };
  return prepared((now) => replaceWithPath(now, { stepIds, path, frame, op }));
}

/**
 * A shape, or text (its letters, from the font's files), into a path that
 * draws the same. The result is the path's id.
 */
export async function toPathFlow(
  photo: PhotoDocument,
  stepId: string,
  ports: Pick<PhotoPorts, 'frame' | 'outlineText'>,
): Promise<Flow<string>> {
  const { frame } = ports;
  const props = textStepProps(photo, stepId);
  if (props) {
    const outline = await ports.outlineText(props, frame);
    if (isOutlineProblem(outline)) return outline;
    if (!pathFits(outline.path)) return { problem: 'too-long' };
    return prepared((now) => convertTextToPath(now, stepId, outline, frame));
  }
  const step = photo.steps.find((each) => each.id === stepId);
  if (!isShapeStep(step)) return { problem: 'nothing' };
  return prepared((now) => convertToPath(now, stepId, frame));
}

/** Merge, rasterize or stamp: the layers drawn into one Pixels layer. Its id is the result. */
export async function bakeFlow(
  photo: PhotoDocument,
  bake: Bake,
  ports: Pick<PhotoPorts, 'bake'>,
): Promise<Flow<string>> {
  const plan = bakePlan(photo, bake);
  if (!plan) return { problem: 'nothing' };
  const baked = await ports.bake(plan);
  if (!baked) return { problem: 'empty' };
  return prepared((now) => bakeLayers(now, bake, baked), [baked.assetId]);
}

/** The selection as the mask of layers `ids`. The steps masked are the result. */
export async function maskFlow(
  photo: PhotoDocument,
  ids: string[],
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>,
): Promise<Flow<string[]>> {
  const mask = await areaMaskFor(photo, ports);
  if (!mask) return { problem: 'nothing' };
  return prepared(
    (now) => maskWithArea(now, { ids, mask }),
    [mask.kind === 'pixels' ? mask.assetId : null],
  );
}

/** What retouching does with the selection: fill it from around, or patch it (`patchArea`). */
export type AreaRetouch =
  | { kind: 'fill'; fill: 'model' | 'texture' }
  | {
      kind: 'patch';
      mode: PatchMode;
      by: { x: number; y: number };
      adapt?: 'heal' | 'copy';
      /** Vanishing Point: the plane it moves along. */
      plane?: PlaneEdges;
    };

/**
 * Photoshop's Edit › Content-Aware Fill and Content-Aware Move of the
 * selection: a content-aware fill or a patch layer whose mask is the
 * selection (`areaMaskFor`), the selection kept. The new step is the result.
 */
export async function areaRetouchFlow(
  photo: PhotoDocument,
  use: AreaRetouch,
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>,
): Promise<Flow<string>> {
  const mask = await areaMaskFor(photo, ports);
  if (!mask) return { problem: 'nothing' };
  return prepared(
    (now, others) =>
      use.kind === 'fill'
        ? contentAwareFill(now, mask, others, { fill: use.fill })
        : patchArea(now, mask, use, others),
    [mask.kind === 'pixels' ? mask.assetId : null],
  );
}

/** The selection filled with a color (or `fill`: a pattern, its mode and opacity) on a new layer on top. The new step is the result. */
export async function fillFlow(
  photo: PhotoDocument,
  fill: string | AreaFill,
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>,
): Promise<Flow<string>> {
  const mask = await areaFillFor(photo, ports);
  if (!mask) return { problem: 'nothing' };
  const contents = typeof fill === 'string' ? { color: fill } : fill;
  return prepared(
    (now, others) => fillArea(now, { ...contents, mask }, others),
    [mask.kind === 'pixels' ? mask.assetId : null],
  );
}

/**
 * Photoshop's Edit › Stroke: a band `width` pixels wide along the
 * selection's edge (inside, centered or outside) filled with `color` on a
 * new layer, the selection as it was. The result is the new step.
 */
export async function strokeSelectionFlow(
  photo: PhotoDocument,
  {
    width,
    color,
    location = 'center',
  }: { width: number; color: string; location?: StrokeLocation },
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>,
): Promise<Flow<string>> {
  const short = Math.min(ports.frame.width, ports.frame.height);
  if (!photo.area || !(width > 0) || !(short > 0))
    return { problem: 'nothing' };
  const band = strokeBand(photo.area, (width / short) * 100, location);
  const made = await fillFlow({ ...photo, area: band }, color, ports);
  if ('problem' in made) return made;
  return {
    ...made,
    make: (now, others) => {
      const edit = made.make(now, others);
      return edit && { ...edit, label: 'Stroke' };
    },
  };
}

/**
 * The selection deleted from Pixels step `stepId`. The result is the step,
 * or null when nothing is left of its pixels.
 */
export async function eraseFlow(
  photo: PhotoDocument,
  stepId: string,
  ports: Pick<PhotoPorts, 'bake'>,
): Promise<Flow<string | null>> {
  const plan = erasePlan(photo, stepId);
  if (!plan) return { problem: 'nothing' };
  const baked = await ports.bake(plan);
  return prepared(
    (now) => eraseInArea(now, { stepId, plan, baked }),
    [baked?.assetId],
  );
}

/** The selection copied to a new Pixels layer: what shows, or one layer (`from`). */
export async function copyFlow(
  photo: PhotoDocument,
  from: string | undefined,
  ports: Pick<PhotoPorts, 'bake'>,
): Promise<Flow<string>> {
  const plan = copyPlan(photo, from);
  if (!plan) return { problem: 'nothing' };
  const baked = await ports.bake(plan);
  if (!baked) return { problem: 'empty' };
  return prepared((now) => copyArea(now, { from, baked }), [baked.assetId]);
}

/** The long side the picture a brush tip is made of is drawn at. */
const TIP_DRAWN = 1024;

/**
 * Photoshop's Edit › Define Brush Preset: layer `from` alone, or what
 * shows (inside the selection when there is one), drawn on white and made
 * a sampled tip, kept as a brush by `name` with `brush`'s other settings
 * (spacing 25% unless given). The result is the brush's id.
 */
export async function defineBrushFlow(
  photo: PhotoDocument,
  { from, name, brush }: { from?: string; name?: string; brush?: Brush },
  ports: Pick<PhotoPorts, 'pixels'>,
): Promise<Flow<string>> {
  const render = brushTipRender(photo, from);
  if (!render) return { problem: 'nothing' };
  const tip = tipFromPixels(await ports.pixels(render, TIP_DRAWN));
  if (!tip) return { problem: 'empty' };
  return prepared((now) =>
    saveBrush(now, {
      name,
      brush: { spacing: 25, ...brush, tip: encodeTip(tip) },
    }),
  );
}

/**
 * Define Pattern: bakes the selection (or the picture, or one layer alone,
 * `from`) and makes it the picture of a pattern fill (`into`, or a new one).
 */
export async function patternFlow(
  photo: PhotoDocument,
  { from, into }: { from?: string; into?: string },
  ports: Pick<PhotoPorts, 'bake'>,
): Promise<Flow<string>> {
  const plan = patternPlan(photo, from);
  if (!plan) return { problem: 'nothing' };
  const baked = await ports.bake(plan);
  if (!baked) return { problem: 'empty' };
  return prepared(
    (now) => definePattern(now, { from, into, baked }),
    [baked.assetId],
  );
}
