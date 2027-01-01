// Edits that need the window first (docs/solid-audit.md, D): paper.js to
// combine outlines, a font's files for letters, the render worker to draw
// pixels. A flow reads the document, asks the window's ports for what it
// needs, and gives back the pure edit to make of the document as it is by
// then. The editor's store commits it; the agent's tools hand it to the
// window. Written once, for both.

import {
  type AnswerJob,
  type Area,
  type AreaAnswer,
  type AreaJob,
  type BlemishFace,
  type Brush,
  type DustSpeck,
  type EyesMade,
  type EyesRequest,
  encodeTip,
  type FaceBlemish,
  isOutlineProblem,
  type LevelCounts,
  type LineSet,
  type OutlineProblem,
  type Paper,
  type PathData,
  type PathOp,
  type Person,
  type PlaneEdges,
  type Rect,
  type Size,
  type SourceAsk,
  type SourceFound,
  type TextOutline,
  TIP_MOST,
  TIP_SIDE,
  type Tip,
  type TracedPicture,
  type TraceJob,
  type TraceSettings,
  type TypeRequest,
  tipFromPixels,
  tipOfAsset,
} from '@photo/engine';

import {
  type AreaFill,
  type AreaMask,
  areaEdgeFor,
  areaFillFor,
  areaMaskFor,
  areaReads,
  type Combine,
  copyArea,
  copyPlan,
  definePattern,
  eraseInArea,
  erasePlan,
  fillArea,
  type MaskPixels,
  maskWithArea,
  patternPlan,
  planReads,
  type StrokeLocation,
  strokeArea,
  strokeBand,
} from './area/area';
import { cleanEdge, maskedLayer } from './area/area-out';
import type { PhotoDocument } from './document';
import { chained, type Edit } from './edit';
import { guarded } from './flow-reads';
import type { NoState } from './history/state-picture';
import { aloneJobs } from './jobs';
import { foundMaskFor, maskAssets, maskOnLayer } from './mask/mask-found';
import { hostedMasks } from './mask/mask-host';
import type { HeldOwn } from './photo/own';
import type { SkyPixels } from './photo/sky-replacement';
import {
  type Bake,
  type Baked,
  type BakedEffect,
  type BakePlan,
  bakeLayers,
  bakePlan,
} from './retouch/bake';
import { brushTipRender, saveBrush } from './retouch/brushes';
import { contentAwareFill, type PatchMode, patchArea } from './retouch/retouch';
import { convertTextToPath, pathFits, textStepProps } from './text/text-path';
import {
  convertToPath,
  isShapeStep,
  replaceWithPath,
  shapeOutlines,
} from './vector/paths';

/** What the window does for an edit of one photo: the work outside a pure function. */
/** Pixels of a part of a picture (RGBA bytes): where it is in it, and how large that is. */
export type PixelsAround = {
  x: number;
  y: number;
  width: number;
  height: number;
  data: Uint8ClampedArray;
  of: Size;
};

/** A picture for its sky: its size, and how much of each line across it is sky, 0–1, from its top, the lines all as tall (`SKY_LINES`). */
export type SkyPicture = { size: Size; lines: readonly number[] };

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
  /** Draws the pictures the style of the layer whose own step is `of` is made of, each before the layer's edge cuts it, from the lowest; `plan` draws the layer alone. */
  effects(plan: BakePlan, of: string): Promise<BakedEffect[]>;
  /** Draws an area (`areaJob`) as a mask kept as an asset, and the box round it; null when it is empty. */
  maskAsset(job: AreaJob): Promise<MaskPixels | null>;
  /** How much of the picture an area (`areaJob`) covers, however softly, where a fill would draw: 0–1 of its pixels. */
  areaShare(job: AreaJob): Promise<number>;
  /** The box (0–1 of the picture) round all an area (`areaJob`) covers; null when it covers nothing. */
  areaBounds(job: AreaJob): Promise<Rect | null>;
  /**
   * The picture a new sky is of (an open photo as it shows, or pixels), its
   * size, and what share of it is sky within its top `height` (0–1), as the
   * sky model finds it. `close` once it is no longer asked.
   */
  skyPicture(of: string | SkyPixels): Promise<SkyPicture>;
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
   * What the picture an area's shape looks at (`answerJob`) says of a place
   * on it: the thing at a point, its people, the color there. A model on
   * the device may look, the first time; what it says is remembered.
   */
  answer(job: AnswerJob): Promise<AreaAnswer>;
  /**
   * The people on the picture the layers draw on (under every layer), found
   * by the people and face models on the device, left to right as Select
   * People numbers them: each one's box (0–1).
   */
  people(): Promise<Person[]>;
  /**
   * The edge of an area as a path in 0–1 units of the picture, where what
   * the worker draws of it is half in; empty when nothing is.
   */
  areaOutline(job: AreaJob, within?: number): Promise<PathData>;
  /**
   * A picture (`job`: what shows, or a layer alone) traced into vector
   * shapes, in its own pixels.
   */
  trace(job: TraceJob, settings: TraceSettings): Promise<TracedPicture>;
  /**
   * A version of this photo's document (`document`: its steps and groups)
   * drawn apart from the photo, nothing about it changed, as a small copy
   * `longestSide` pixels on its long side: RGBA bytes to measure.
   */
  pixels(
    document: Pick<PhotoDocument, 'steps' | 'groups'>,
    longestSide: number,
  ): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
  /** The dust of the sensor in a picture (`pixels`, handed over), however faint. */
  dust(picture: {
    width: number;
    height: number;
    data: Uint8ClampedArray;
  }): Promise<DustSpeck[]>;
  /**
   * The photo's own settings (`document`: `ownSettings`, as they are or
   * would be) drawn on a small copy, `longestSide` pixels on its long side,
   * nothing about the photo changed: RGBA bytes to measure its light and
   * color by. What a cutout took away or painted, and what a model filled,
   * says nothing of them: it is clear here, and no such model runs again.
   */
  measure(
    document: Pick<PhotoDocument, 'steps' | 'groups'>,
    longestSide: number,
  ): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
  /**
   * A few pixels round a point (0–1 of the picture), at least 5 × 5 of the
   * photo's own size, of the picture step `after` leaves (null: of the
   * photo as opened): RGBA bytes, those past its edges left out.
   */
  patch(
    at: { x: number; y: number },
    after: string | null,
  ): Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
  /**
   * The pixels round each of some places (0–1 of the picture), a square as
   * wide as that share of the picture's shorter side, at the photo's own
   * size, of the picture step `after` leaves (null: of the photo as opened).
   */
  around(
    places: readonly { x: number; y: number; share: number }[],
    after: string | null,
  ): Promise<PixelsAround[]>;
  /**
   * The marks on the skin of some faces (`faceBlemishes`), however faint,
   * worked out off the window's thread. The faces' pixels are handed over.
   */
  blemishes(faces: readonly BlemishFace[]): Promise<FaceBlemish[]>;
  /** The open eyes of another picture made ready for where they go (`EyesRequest`), off the window's thread. The pixels are handed over. */
  openEyes(request: EyesRequest): Promise<EyesMade>;
  /**
   * A line of the picture (a `strip` answered) taken apart: its letters, what
   * is behind them, and the fonts it may be set in, worked out off the
   * window's thread. The strip's pixels are handed over.
   */
  lineSet(line: Omit<TypeRequest, 'installed'>): Promise<LineSet | null>;
  /**
   * Where a healing stroke copies from by itself (`sourceAsk`), at the
   * photo's own size: the place round it that fits best, or the next ones;
   * null when none does. It doesn't wait for the photo to be calculated.
   */
  findSource(ask: SourceAsk): Promise<SourceFound | null>;
  /** The levels of the photo as it was opened, counted as the histogram counts them. */
  openedLevels(): Promise<LevelCounts>;
  /**
   * Bytes worked out here kept as an asset (a float TIFF); its id. RGBA,
   * or one a pixel when `samples` is 1: a mask's alpha.
   */
  keep(picture: {
    width: number;
    height: number;
    data: Uint8ClampedArray;
    samples?: 1 | 4;
  }): Promise<string>;
  /** A brush's tip kept as an asset (`tipFile`), every pixel as it is; its id. */
  keepTip(tip: Tip): Promise<string>;
  /**
   * The camera data (linear pixels) of the RAW file the photo was opened
   * from, as an asset the window keeps itself (never the flow's to let go);
   * null when it wasn't opened from one. Throws when that can't be read.
   */
  cameraData?(): Promise<string | null>;
  /** The automatic gain (`rawGain`) of camera data, by its asset. */
  cameraGain?(linear: string): Promise<number>;
};

/** Why a flow has nothing to give. */
export type FlowProblem =
  /** There is nothing it works on: no selection, not a shape or text, nothing to bake. */
  | { problem: 'nothing' }
  /** Combining takes two or more shapes; `count` are. */
  | { problem: 'too-few'; count: number }
  /** What the window made is empty: nothing left of shapes, nothing drawn. */
  | { problem: 'empty' }
  /** More than half the picture would be filled from the rest of it. `assets`: made for it, to let go of. */
  | { problem: 'too-wide'; assets: string[] }
  /** The layer's mask is another's brightness, which nothing can be taken from. */
  | { problem: 'masked' }
  /** More letters than one path holds. */
  | { problem: 'too-long' }
  /** There is no face number so-and-so: `count` faces were found. */
  | { problem: 'no-face'; count: number }
  /** There is no text in the photo, or none of it stands apart from what is behind it. */
  | { problem: 'no-words' }
  /** The other picture has no eyes to put there. */
  | { problem: 'no-eyes' }
  /** No pupil a flash lit there; or all of them are marked. */
  | { problem: 'no-red' }
  | { problem: 'already' }
  /** There is no body number so-and-so: `count` bodies were found. */
  | { problem: 'no-body'; count: number }
  /** Crops, resizes or turns besides the one the edit sets: undo or hide them first. */
  | { problem: 'reframed' }
  /** Camera RAW needs a photo opened from a camera RAW file. */
  | { problem: 'not-raw' }
  /** Layers of the photo's own it would change are hidden or locked. */
  | { problem: 'held'; held: HeldOwn[] }
  /** The color there can't be read: a channel is clipped, or rolled off to white. */
  | { problem: 'too-bright' }
  | { problem: 'too-dark' }
  /** Nothing of the photo shows there. */
  | { problem: 'clear' }
  /** The photo as it was can't be drawn on today's canvas, or not without a model again (`unkept`). */
  | { problem: 'no-state'; why: NoState | 'unkept' }
  /** There is no photo under the layers, whose color it would set. */
  | { problem: 'blank' }
  /** The photo has no sky to put another in place of. */
  | { problem: 'no-sky' }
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
  /**
   * Whether what the flow read (`guarded`) is as it was in `now`; when not,
   * `make` makes nothing of it. Absent: it read nothing that can go stale.
   */
  still?: (now: PhotoDocument) => boolean;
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
  return guarded(photo, { steps: stepIds }, (now) =>
    replaceWithPath(now, { stepIds, path, frame, op }),
  );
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
    // The letters' layout: the text, and what it wraps round.
    return guarded(
      photo,
      { steps: [stepId], also: (now) => textStepProps(now, stepId) },
      (now) => convertTextToPath(now, stepId, outline, frame),
    );
  }
  const step = photo.steps.find((each) => each.id === stepId);
  if (!isShapeStep(step)) return { problem: 'nothing' };
  return prepared((now) => convertToPath(now, stepId, frame));
}

/**
 * A flow with one more edit after its own (`then`, of what it made), both
 * one undo.
 */
export const thenEdit = <R>(
  flow: Flow<R>,
  then: (now: PhotoDocument, result: R) => Edit<unknown> | null,
): Flow<R> =>
  isFlowProblem(flow)
    ? flow
    : {
        ...flow,
        make: (now, others) => {
          const made = flow.make(now, others);
          if (!made) return null;
          const both = chained(now, [
            () => made,
            (next) => then(next, made.result),
          ]);
          return both && { ...made, ...both, result: made.result };
        },
      };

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
  return guarded(
    photo,
    { also: (now) => bakePlan(now, bake) },
    (now) => {
      const made = bakeLayers(now, bake, baked);
      return made && { ...made, again: { find: 'bake', bake } };
    },
    [baked.assetId],
  );
}

/**
 * What a flow made of the selection (`mask`, of `area`) makes of the
 * document as it is by then: nothing when the selection, or what its
 * shapes look at, changed meanwhile (`areaReads`).
 */
const ofArea = <R>(
  photo: PhotoDocument,
  area: Area | undefined,
  mask: AreaMask,
  make: Prepared<R>['make'],
): Prepared<R> =>
  guarded(
    photo,
    { also: (now) => areaReads(now, area) },
    make,
    maskAssets(mask),
  );

/** The selection as the mask of layers `ids`. The steps masked are the result. */
export async function maskFlow(
  photo: PhotoDocument,
  ids: string[],
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>,
): Promise<Flow<string[]>> {
  const mask = await foundMaskFor(photo, ports);
  if (!mask) return { problem: 'nothing' };
  return ofArea(photo, photo.area, mask, (now) => {
    const hosts = hostedMasks(now, ids);
    const edit = maskWithArea(hosts.photo, {
      ids: hosts.ids,
      mask: (step) =>
        mask.kind === 'area'
          ? { kind: 'area', area: maskOnLayer(hosts.photo, step, mask.area) }
          : mask,
      decontaminate: photo.area?.decontaminate,
    });
    return edit && { ...edit, groups: hosts.photo.groups };
  });
}

/**
 * What shows on a new layer on top with the selection as its mask
 * (`maskedLayer`): Select and Mask's New Layer with Layer Mask. The
 * selection is kept; the new Pixels step's id is the result.
 */
export async function maskedLayerFlow(
  photo: PhotoDocument,
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset' | 'bake'>,
): Promise<Flow<string>> {
  const plan = bakePlan(photo, { kind: 'stamp' });
  if (!plan) return { problem: 'nothing' };
  const mask = await areaMaskFor(photo, ports);
  if (!mask) return { problem: 'nothing' };
  const baked = await ports.bake(plan);
  if (!baked) return { problem: 'empty' };
  return guarded(
    photo,
    {
      also: (now) => [
        areaReads(now, photo.area),
        bakePlan(now, { kind: 'stamp' }),
      ],
    },
    (now) =>
      maskedLayer(now, {
        baked,
        mask,
        decontaminate: photo.area?.decontaminate,
      }),
    [baked.assetId, mask.kind === 'pixels' ? mask.assetId : null],
  );
}

/** Only the old background's color taken from along the selection's edge (`cleanEdge`). The new step's id is the result. */
export async function cleanEdgeFlow(
  photo: PhotoDocument,
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>,
): Promise<Flow<string>> {
  const mask = await areaMaskFor(photo, ports);
  if (!mask) return { problem: 'nothing' };
  return ofArea(photo, photo.area, mask, (now) =>
    cleanEdge(now, { mask, amount: photo.area?.decontaminate }),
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
  return ofArea(photo, photo.area, mask, (now, others) =>
    use.kind === 'fill'
      ? contentAwareFill(now, mask, others, { fill: use.fill })
      : patchArea(now, mask, use, others),
  );
}

/** `area` (of the selection) filled on a new layer on top. */
async function fillOf(
  photo: PhotoDocument,
  area: Area | undefined,
  fill: string | AreaFill,
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>,
): Promise<Flow<string>> {
  const mask = await areaFillFor({ ...photo, area }, ports);
  if (!mask) return { problem: 'nothing' };
  const contents = typeof fill === 'string' ? { color: fill } : fill;
  return ofArea(photo, area, mask, (now, others) =>
    fillArea(now, { ...contents, mask }, others),
  );
}

/** The selection filled with a color (or `fill`: a pattern, its mode and opacity) on a new layer on top. The new step is the result. */
export const fillFlow = (
  photo: PhotoDocument,
  fill: string | AreaFill,
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>,
): Promise<Flow<string>> => fillOf(photo, photo.area, fill, ports);

/**
 * Photoshop's Edit › Stroke: a line `width` pixels wide along the
 * selection's edge (inside, centered or outside) in `color` on a new layer,
 * the selection as it was: a path, whose width stays a value. Along an edge
 * that is soft, the line is as soft, so it is a band filled (`strokeBand`).
 * The result is the new step.
 */
export async function strokeSelectionFlow(
  photo: PhotoDocument,
  {
    width,
    color,
    location = 'center',
  }: { width: number; color: string; location?: StrokeLocation },
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset' | 'areaOutline'>,
): Promise<Flow<string>> {
  const { area } = photo;
  const short = Math.min(ports.frame.width, ports.frame.height);
  if (!area || !(width > 0) || !(short > 0)) return { problem: 'nothing' };
  const share = (width / short) * 100;
  if (area.feather) {
    const band = strokeBand(area, share, location);
    const made = await fillOf(photo, band, color, ports);
    if ('problem' in made) return made;
    return {
      ...made,
      make: (now, others) => {
        const edit = made.make(now, others);
        return edit && { ...edit, label: 'Stroke' };
      },
    };
  }
  const edge = await areaEdgeFor(photo, ports);
  if (!edge) return { problem: 'nothing' };
  return guarded(
    photo,
    { also: (now) => areaReads(now, area) },
    (now, others) =>
      strokeArea(now, { edge, width: share, color, location }, others),
  );
}

/** How far a path made of a selection may lie from its edge when it isn't said, in pixels. */
export const PATH_WITHIN = 1;

/**
 * Photoshop's Make Work Path: the selection's edge as a path layer of its
 * own, off it by no more than `within` pixels, as few points as that takes;
 * a soft one's where it is half in. Drawn as a line `width` (% of the
 * picture's shorter side) wide. The selection stays; the result is the new
 * step.
 */
export async function selectionPathFlow(
  photo: PhotoDocument,
  {
    within = PATH_WITHIN,
    width,
    color,
  }: { within?: number; width: number; color: string },
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'areaOutline'>,
): Promise<Flow<string>> {
  const { area } = photo;
  const edge = area && (await areaEdgeFor(photo, ports, within));
  if (!area || !edge) return { problem: 'nothing' };
  if (!pathFits(edge)) return { problem: 'too-long' };
  return guarded(
    photo,
    { also: (now) => areaReads(now, area) },
    (now, others) => {
      const made = strokeArea(now, { edge, width, color }, others);
      return made && { ...made, label: 'Path from selection' };
    },
  );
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
  return guarded(
    photo,
    { steps: [stepId], also: (now) => planReads(now, erasePlan(now, stepId)) },
    (now) => eraseInArea(now, { stepId, baked }),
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
  return guarded(
    photo,
    { also: (now) => planReads(now, copyPlan(now, from)) },
    (now) => copyArea(now, { from, baked }),
    [baked.assetId],
  );
}

/**
 * Photoshop's Edit › Define Brush Preset: layer `from` alone, or what
 * shows (inside the selection when there is one), drawn on white and made
 * a sampled tip, kept as a brush by `name` with `brush`'s other settings
 * (spacing 25% unless given). The tip is the photo's own pixels, a small
 * one in the brush itself and a larger one as an asset. The result is the
 * brush's id.
 */
export async function defineBrushFlow(
  photo: PhotoDocument,
  { from, name, brush }: { from?: string; name?: string; brush?: Brush },
  ports: Pick<PhotoPorts, 'pixels' | 'frame' | 'keepTip'>,
): Promise<Flow<string>> {
  const render = brushTipRender(photo, from);
  if (!render) return { problem: 'nothing' };
  const { width, height } = ports.frame;
  const drawn = await ports.pixels(render, TIP_MOST);
  const tip = tipFromPixels(drawn, TIP_MOST);
  if (!tip) return { problem: 'empty' };
  const longest = Math.max(tip.width, tip.height);
  const asset = longest > TIP_SIDE ? await ports.keepTip(tip) : null;
  const madeSize = Math.min(
    TIP_MOST,
    Math.round(
      (longest * Math.max(width, height)) / Math.max(drawn.width, drawn.height),
    ),
  );
  // The layer alone, or the selection what shows is cut to.
  return guarded(
    photo,
    { also: (now) => (from ? aloneJobs(now, from) : areaReads(now)) },
    (now) =>
      saveBrush(now, {
        name,
        brush: {
          spacing: 25,
          madeSize,
          ...brush,
          tip: asset ? tipOfAsset(asset) : encodeTip(tip),
        },
      }),
    asset ? [asset] : [],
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
  return guarded(
    photo,
    { also: (now) => planReads(now, patternPlan(now, from)) },
    (now) => definePattern(now, { from, into, baked }),
    [baked.assetId],
  );
}
