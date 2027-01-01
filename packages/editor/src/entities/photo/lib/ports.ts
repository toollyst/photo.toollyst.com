import {
  ALL_SKY,
  areaJob,
  type Baked,
  type BakedEffect,
  type BakePlan,
  type Flow,
  type FlowProblem,
  isFlowProblem,
  type PhotoDocument,
  type PhotoPorts,
  SKY_LINES,
  type SkyPicture,
  type SkyPixels,
  stepRefs,
  underEdge,
  withNoise,
} from '@photo/doc';
import {
  type AnswerJob,
  type AreaAnswer,
  type AreaExtent,
  type AreaJob,
  type AreaReport,
  type BakeReport,
  combinePaths,
  type InstalledFace,
  isTraceStopped,
  type KnownAnswers,
  type MaskBytes,
  outlineText,
  type PaintedEdge,
  PEOPLE_SIDE,
  type Rect,
  renderEngine,
  type Size,
  type StopSignal,
  type TracedPicture,
  type TraceJob,
  type TraceSettings,
  tipFile,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';
import { loadPaper } from '../../../shared/lib/paper';
import { pixelFileOf } from '../../../shared/lib/pixel-file';
import { findBodies, findFaces, findPeople } from '../../../shared/models';
import { localFonts } from '../../../shared/platform';
import { answersKnown } from '../model/answers';
import { addAsset, assetBlob, forgetAssets } from '../model/assets';
import { cameraData, cameraGain } from '../model/camera-data';
import { usePhotoStore } from '../model/store';
import { layerFrame, layerFrameKey, photoSize } from './frame';
import { aroundOf, measurerOf, openedLevelsOf, patchOf } from './measure';
import { gatherNotDrawn, LayersNotDrawn, mustDraw } from './not-drawn';
import { asNotKept } from './picture-with';
import { plainShare } from './plain-share';
import { documentPixels } from './render-steps';

/** Nothing answered before. */
const NO_KNOWN: KnownAnswers = { bound: {}, keys: {} };

/** The long side, in pixels, of the copy faces are looked for on. */
const FACE_SIDE = 1280;

/**
 * Draws a bake's plan into pixels in the render worker and keeps them as an
 * asset: what `bakeLayers` puts in place of the layers. Null when the
 * layers draw nothing; throws when one of them can't be drawn. `draft` is
 * the document the plan is of, when not the photo's own.
 */
async function bakePixels(
  photoId: string,
  plan: BakePlan,
  draft?: Pick<PhotoDocument, 'steps' | 'groups'>,
): Promise<Baked | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  // Over a clear picture, what is under only gives its size.
  mustDraw(photoId, plan.clear ? plan.draw : [...plan.under, ...plan.draw], {
    draft: !!draft,
  });
  const apart = gatherNotDrawn({ ...photo, ...draft });
  const drawn = plan.area && {
    ...plan,
    area: withNoise({ ...photo, ...draft }, plan.area, photoSize(photo)),
  };
  const { under, draw, clear, area, over } = drawn ?? plan;
  // A moment looked back at: what models said of it before, and none asked.
  const known = plan.kept && (answersKnown(photoId, plan.kept) ?? NO_KNOWN);
  const report = await renderEngine
    .bake(photoId, { under, draw, clear, area, known, over }, apart.failed)
    .catch((error) => {
      throw asNotKept(error);
    });
  const lost = apart.layers();
  if (lost.length) throw new LayersNotDrawn(lost, photoId);
  return report && bakedOf(report, plan);
}

/** A bake's pixels kept as an asset, and where they lie. */
function bakedOf(
  report: BakeReport & { smoothed?: true },
  plan: BakePlan,
): Baked {
  const { frame } = report;
  return {
    assetId: addAsset(report.blob),
    placement: {
      x: report.x / frame.width,
      y: report.y / frame.height,
      width: report.width / frame.width,
      height: report.height / frame.height,
      rotation: 0,
    },
    plan,
    ...(report.smoothed ? { smoothed: true } : {}),
  };
}

/** The pictures a layer's style is made of, as assets (`PhotoPorts.effects`); throws when what is on it can't be drawn. */
async function bakeEffects(
  photoId: string,
  plan: BakePlan,
  of: string,
  draft?: Pick<PhotoDocument, 'steps' | 'groups'>,
): Promise<BakedEffect[]> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  void renderEngine.open(photoId, photo.source.blob);
  mustDraw(photoId, plan.draw, { draft: !!draft });
  const apart = gatherNotDrawn({ ...photo, ...draft });
  const made = await renderEngine.bakeEffects(photoId, plan, of, apart.failed);
  const lost = apart.layers();
  if (lost.length) throw new LayersNotDrawn(lost, photoId);
  return made.map(({ report, ...part }) => ({
    ...part,
    baked: bakedOf(report, plan),
  }));
}

/** How long a trace runs before a toast says what it is doing. */
const SLOW_TRACE_MS = 400;

/**
 * A picture traced off the render worker (`renderEngine.trace`), at its
 * own size: one that takes a while shows a toast of what it is doing (the
 * worker's words) with Cancel, gone when it is done. Cancel, or `signal`
 * (the agent's call canceled), stops it: nothing comes of it, and a toast
 * says so.
 */
async function tracePixels(
  photoId: string,
  [job, settings]: Parameters<PhotoPorts['trace']>,
  signal?: StopSignal,
): Promise<TracedPicture> {
  const stop = new AbortController();
  const stopped = () => stop.abort();
  signal?.addEventListener('abort', stopped, { once: true });
  if (signal?.aborted) stop.abort();
  let doing = translate('Tracing the image…');
  let busy: ReturnType<typeof toast.add> | null = null;
  const slow = setTimeout(() => {
    busy = toast.add({
      type: 'loading',
      title: doing,
      timeout: 0,
      actionProps: { children: translate('Cancel'), onClick: stopped },
    });
  }, SLOW_TRACE_MS);
  try {
    return await renderEngine.trace(photoId, job, settings, {
      status: (message) => {
        doing = translate(message);
        if (busy) toast.update(busy, { title: doing });
      },
      signal: stop.signal,
    });
  } catch (error) {
    if (isTraceStopped(error)) {
      toast.add({
        title: translate('The trace was stopped'),
        description: translate('Nothing was added.'),
      });
    }
    throw error;
  } finally {
    clearTimeout(slow);
    signal?.removeEventListener('abort', stopped);
    if (busy) toast.close(busy);
  }
}

/**
 * A picture traced as `photoPorts`' `trace` does, but told nothing of: for
 * a screen that says itself how far it is, and stops it (`signal`).
 */
export async function traceShapes(
  photoId: string,
  job: TraceJob,
  settings: TraceSettings,
  options?: Parameters<typeof renderEngine.trace>[3],
): Promise<TracedPicture> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  mustDraw(photoId, job.jobs ?? [], { draft: false });
  void renderEngine.open(photoId, photo.source.blob);
  return renderEngine.trace(photoId, job, settings, options);
}

/** The box round all an area covers, 0–1 of its picture, as the render worker told it when it wrote the mask; null for one hardly there. */
function sharesOf({ bounds, frame }: AreaExtent): Rect | null {
  return (
    bounds && {
      x: bounds.x / frame.width,
      y: bounds.y / frame.height,
      width: bounds.width / frame.width,
      height: bounds.height / frame.height,
    }
  );
}

/** An area as the render worker is asked for it, the photo open there. */
function areaAsked(
  photoId: string,
  job: AreaJob,
  document?: Pick<PhotoDocument, 'steps' | 'groups'>,
): AreaJob {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  return withNoise({ ...photo, ...document }, job, photoSize(photo));
}

/** Pictures looked at for their sky, each under a name of its own in the engine. */
let skies = 0;

/** A new sky's picture: an open photo as it shows, or an asset's pixels, opened beside them while it is looked at. */
async function skyPictureOf(of: string | SkyPixels): Promise<SkyPicture> {
  const linesOf = async (id: string, job: AreaJob | null) =>
    (job && (await renderEngine.areaMeasure(id, job, SKY_LINES))?.lines) ?? [0];
  if (typeof of === 'string') {
    await usePhotoStore.getState().computePhoto(of);
    const photo = usePhotoStore.getState().photos[of];
    if (!photo) throw new Error(`There is no photo ${of}.`);
    const job = areaJob(photo, ALL_SKY);
    return {
      size: layerFrame(photo),
      lines: await linesOf(of, job && areaAsked(of, job)),
    };
  }
  const blob = assetBlob(of.asset);
  if (!blob) throw new Error('The sky’s picture is gone.');
  const key = `sky:${++skies}`;
  void renderEngine.open(key, blob);
  try {
    const job = areaJob({ steps: [], groups: {} }, ALL_SKY);
    return { size: of, lines: await linesOf(key, job) };
  } finally {
    renderEngine.close(key);
  }
}

/** An area of a photo (of `document`, when not its own) drawn as a mask over its picture (a float TIFF) in the render worker; `keep`: the file is kept as an asset next. */
export async function areaPixels(
  photoId: string,
  job: AreaJob,
  document?: Pick<PhotoDocument, 'steps' | 'groups'>,
  keep = false,
): Promise<AreaReport | null> {
  return renderEngine.area(photoId, areaAsked(photoId, job, document), keep);
}

/**
 * What `document` has selected, drawn over the photo's picture in the
 * render worker as bytes, no file made of it: what the line round it is
 * drawn from.
 */
export async function areaBytes(
  photoId: string,
  document: Parameters<typeof areaJob>[0],
  options?: Parameters<typeof renderEngine.areaMask>[2],
): Promise<MaskBytes> {
  const photo = usePhotoStore.getState().photos[photoId];
  const job = areaJob(document);
  if (!photo || !job) throw new Error('Nothing is selected.');
  void renderEngine.open(photoId, photo.source.blob);
  return renderEngine.areaMask(
    photoId,
    withNoise({ ...photo, ...document }, job, photoSize(photo)),
    options,
  );
}

/** A layer's mask (`maskJob`) as a small picture, a byte a pixel: no model is asked for it, and it fails where only one could tell. */
export async function maskSmall(
  photoId: string,
  { job, stepId }: { job: AreaJob; stepId: string },
  size: Size,
): Promise<MaskBytes> {
  return renderEngine.areaMask(photoId, areaAsked(photoId, job), {
    small: { ...size, step: stepId },
  });
}

/**
 * What the edge of `document`'s selection is refined on, and what is painted
 * on it, in the render worker, but for what is `known`: what a hand on it is
 * followed by.
 */
export async function areaEdge(
  photoId: string,
  document: Parameters<typeof areaJob>[0],
  known?: Parameters<typeof renderEngine.areaEdge>[2],
): Promise<PaintedEdge> {
  const photo = usePhotoStore.getState().photos[photoId];
  const job = areaJob({ ...document, drawn: underEdge(document) });
  if (!photo || !job) throw new Error('Nothing is selected.');
  void renderEngine.open(photoId, photo.source.blob);
  return renderEngine.areaEdge(
    photoId,
    withNoise({ ...photo, ...document }, job, photoSize(photo)),
    known,
  );
}

/** What the last stroke of the photo's selection took was found under the hand already: the render worker is given that. */
export function areaRubbed(
  photoId: string,
  found: Parameters<typeof renderEngine.areaRubbed>[2],
) {
  const photo = usePhotoStore.getState().photos[photoId];
  const job = photo && areaJob(photo);
  if (job) renderEngine.areaRubbed(photoId, areaAsked(photoId, job), found);
}

/** What the photo's picture says of a place on it (`renderEngine.answer`), as it is calculated now. */
export async function areaAnswer(
  photoId: string,
  job: AnswerJob,
  options?: Parameters<typeof renderEngine.answer>[2],
): Promise<AreaAnswer> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  void renderEngine.open(photoId, photo.source.blob);
  return renderEngine.answer(photoId, job, options);
}

/** The fonts installed here but for their italics; none where they can't be told. */
async function uprightFaces(): Promise<InstalledFace[]> {
  const all = await localFonts()
    ?.list()
    .catch(() => []);
  return (all ?? [])
    .filter(({ style }) => !/italic|oblique/i.test(style))
    .map(({ name, family }) => ({ name, family }));
}

/**
 * What this window does for an edit of a photo (doc's flows):
 * paper.js from the CDN to combine and reshape outlines, a font's files for letters,
 * the render worker to draw pixels on the photo as it is computed now (and
 * to trace them), the face model on the picture under the layers (or on
 * the photo as opened). The editor's features and the agent's tools
 * (editor-ai) use the same.
 */
export function photoPorts(
  photoId: string,
  {
    signal,
    document,
  }: {
    /** Stops what the ports do that can be stopped (a trace): the agent's call canceled. */
    signal?: StopSignal;
    /** The document the edit is worked out on, when not the photo's own: what an agent proposed. */
    document?: Pick<PhotoDocument, 'steps' | 'groups'>;
  } = {},
): PhotoPorts {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  const computed = async () => {
    const { computePhoto } = usePhotoStore.getState();
    await computePhoto(photoId);
    // The photos only the draft shows: the photo's own come with it.
    for (const id of document ? stepRefs(document.steps) : []) {
      await computePhoto(id);
    }
  };
  /** Where an area is and how much of the picture it covers, no file made of it. */
  const measured = async (job: AreaJob) => {
    await computed();
    return renderEngine.areaMeasure(photoId, areaAsked(photoId, job, document));
  };
  return {
    // The canvas at full size, as the document says (RT-184).
    frame: layerFrame(photo, document),
    combine: async (op, outlines) =>
      combinePaths(await loadPaper(), op, outlines),
    paper: loadPaper,
    // The font's files load when first needed.
    outlineText: (props, frame) => outlineText(props, frame),
    async bake(plan) {
      // The worker draws on the photo's latest pixels.
      await computed();
      return bakePixels(photoId, plan, document);
    },
    async effects(plan, of) {
      await computed();
      return bakeEffects(photoId, plan, of, document);
    },
    cameraData: () => cameraData(photoId),
    cameraGain,
    measure: measurerOf(photoId),
    patch: (at, after) => patchOf(photoId, at, after, document),
    around: (places, after) => aroundOf(photoId, places, after, document),
    blemishes: (faces) => renderEngine.blemishes(faces),
    dust: (picture) => renderEngine.dust(picture),
    openEyes: (request) => renderEngine.openEyes(request),
    lineSet: async (line) =>
      renderEngine.lineSet({ ...line, installed: await uprightFaces() }),
    openedLevels: () => openedLevelsOf(photoId),
    async areaOutline(job, within) {
      await computed();
      return renderEngine.areaOutline(
        photoId,
        areaAsked(photoId, job, document),
        within,
      );
    },
    async maskAsset(job) {
      await computed();
      const report = await areaPixels(photoId, job, document, true);
      if (!report) return null;
      const bounds = sharesOf(report);
      return {
        assetId: addAsset(report.blob, undefined, report.held),
        ...(bounds ? { bounds } : {}),
      };
    },
    async answer(job) {
      await computed();
      return areaAnswer(photoId, job);
    },
    async areaShare(job) {
      // Strokes and boxes alone say it themselves: nothing is waited for.
      return (
        plainShare(job, layerFrame(photo, document)) ??
        (await measured(job))?.share ??
        0
      );
    },
    findSource(ask) {
      void renderEngine.open(photoId, photo.source.blob);
      return renderEngine.findSource(photoId, ask);
    },
    async areaBounds(job) {
      const at = await measured(job);
      return at && sharesOf(at);
    },
    skyPicture: skyPictureOf,
    async faces(on) {
      await computed();
      const now = usePhotoStore.getState().photos[photoId] ?? photo;
      const key = on === 'photo' ? 'source' : layerFrameKey(now);
      const bitmap = await renderEngine.frame(photoId, key, {
        maxSide: FACE_SIDE,
      });
      try {
        return await findFaces(bitmap);
      } finally {
        bitmap.close();
      }
    },
    async bodies() {
      await computed();
      const now = usePhotoStore.getState().photos[photoId] ?? photo;
      const bitmap = await renderEngine.frame(photoId, layerFrameKey(now), {
        maxSide: FACE_SIDE,
      });
      return findBodies(bitmap);
    },
    async people() {
      await computed();
      const now = usePhotoStore.getState().photos[photoId] ?? photo;
      // The size the render worker looks for people at, so both number them alike.
      const bitmap = await renderEngine.frame(photoId, layerFrameKey(now), {
        maxSide: PEOPLE_SIDE,
      });
      return findPeople(bitmap);
    },
    async trace(job, settings) {
      await computed();
      mustDraw(photoId, job.jobs ?? [], { draft: !!document });
      // The worker traces the photo's pixels, so it must have it open.
      void renderEngine.open(photoId, photo.source.blob);
      return tracePixels(photoId, [job, settings], signal);
    },
    keep: async (picture) => addAsset(await pixelFileOf(picture)),
    keepTip: async (tip) => addAsset(await tipFile(tip)),
    // Drawn apart from the photo: a version of it, nothing about it changed.
    pixels: (document, longestSide) =>
      documentPixels(photo.source.blob, document, longestSide, photoId),
  };
}

/** How committing what a flow prepared went. */
export type FlowOutcome<R> =
  | { done: true; result: R }
  /** Why not: the flow's problem, or the photo changed meanwhile. */
  | { done: false; problem: FlowProblem | { problem: 'changed' } };

/**
 * Commits what a flow prepared, made of the photo as it is now: one undo.
 * When it does not happen, the assets kept for it are let go: `changed`
 * when what it read changed meanwhile (its `still`), else `nothing`.
 * `live`: a hand did it, and sees it at the size of the screen first.
 */
export function commitFlow<R>(
  photoId: string,
  flow: Flow<R>,
  { live = false }: { live?: boolean } = {},
): FlowOutcome<R> {
  if (isFlowProblem(flow)) {
    if (flow.problem === 'too-wide') forgetAssets(flow.assets);
    return { done: false, problem: flow };
  }
  let stale = false;
  const result = usePhotoStore.getState().edit(photoId, (now, others) => {
    stale = flow.still?.(now) === false;
    const edit = flow.make(now, others);
    return edit && live ? { ...edit, live } : edit;
  });
  if (result !== undefined) return { done: true, result };
  forgetAssets(flow.assets);
  return { done: false, problem: { problem: stale ? 'changed' : 'nothing' } };
}

/**
 * Tells the person a flow's edit did not happen because the layers it
 * read changed while the window worked (paper.js or a font loading):
 * true when that is why.
 */
export function toldChanged<R>(outcome: FlowOutcome<R>): boolean {
  if (outcome.done || outcome.problem.problem !== 'changed') return false;
  toast.add({
    title: translate('Nothing changed'),
    description: translate('The layers changed meanwhile. Try again.'),
  });
  return true;
}
