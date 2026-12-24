import {
  type Baked,
  type BakePlan,
  type Flow,
  type FlowProblem,
  isFlowProblem,
  type PhotoDocument,
  type PhotoPorts,
  stepRefs,
} from '@photo/doc';
import {
  type AreaJob,
  type AreaReport,
  changedMeanwhile,
  combinePaths,
  isTraceStopped,
  outlineText,
  PEOPLE_SIDE,
  renderEngine,
  type StopSignal,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';
import { isRaw } from '../../../shared/lib/image';
import { loadPaper } from '../../../shared/lib/paper';
import { pixelFileOf } from '../../../shared/lib/pixel-file';
import { rawCameraData } from '../../../shared/lib/raw';
import { findBodies, findFaces, findPeople } from '../../../shared/models';
import { addAsset, forgetAssets, setAssetOrigin } from '../model/assets';
import { photoOrigin } from '../model/origins';
import { usePhotoStore } from '../model/store';
import { layerFrame, layerFrameKey } from './frame';
import { drawArea, drawable, drawBake } from './loops';
import { gatherNotDrawn, LayersNotDrawn, mustDraw } from './not-drawn';
import { documentPixels } from './render-steps';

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
  void renderEngine.open(photoId, photo.source.blob, photo.sourceBits);
  // Over a clear picture, what is under only gives its size.
  mustDraw(photoId, plan.clear ? plan.draw : [...plan.under, ...plan.draw], {
    draft: !!draft,
  });
  const apart = gatherNotDrawn({ ...photo, ...draft });
  const report = await drawBake(photoId, plan, apart.failed);
  const lost = apart.layers();
  if (lost.length) throw new LayersNotDrawn(lost, photoId);
  if (!report) return null;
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
  };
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
): Promise<string> {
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
    const under = drawable(photoId, job.under).jobs;
    return await renderEngine.trace(photoId, { ...job, under }, settings, {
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

/** An area drawn as a mask over its picture (a float TIFF) in the render worker. */
export async function areaPixels(
  photoId: string,
  job: AreaJob,
): Promise<AreaReport | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob, photo.sourceBits);
  return drawArea(photoId, job);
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
  /**
   * What `ask` reads of the photo as it is computed now; asked once more,
   * once it is computed again, when a photo it reads changed meanwhile.
   */
  const fresh = async <T>(ask: () => Promise<T>): Promise<T> => {
    await computed();
    try {
      return await ask();
    } catch (error) {
      if (!changedMeanwhile(error)) throw error;
      await computed();
      return ask();
    }
  };
  return {
    // The canvas at full size, as the document says (RT-184).
    frame: layerFrame(photo, document),
    combine: async (op, outlines) =>
      combinePaths(await loadPaper(), op, outlines),
    paper: loadPaper,
    // The font's files load when first needed.
    outlineText: (props, frame) => outlineText(props, frame),
    // The worker draws on the photo's latest pixels.
    bake: (plan) => fresh(() => bakePixels(photoId, plan, document)),
    async cameraData(asked) {
      const id = asked || photoId;
      const origin = photoOrigin(id);
      const file = origin?.kind === 'file' ? origin.file : null;
      if (!file || !isRaw(file)) {
        // Opened from a RAW once, but what is here is not its file (a project).
        const { name = '' } = usePhotoStore.getState().photos[id] ?? {};
        if (asked !== undefined && isRaw(new File([], name))) {
          throw new Error(`The camera RAW file of ${name} is not here.`);
        }
        return null;
      }
      const linear = addAsset(await rawCameraData(file));
      setAssetOrigin(linear, { file, part: { kind: 'raw' } });
      return linear;
    },
    forget: forgetAssets,
    async maskAsset(job) {
      const report = await fresh(() => areaPixels(photoId, job));
      return report ? addAsset(report.blob) : null;
    },
    async areaBounds(job) {
      const report = await fresh(() => areaPixels(photoId, job));
      // Measured by the render worker as it wrote the mask: not read here.
      const box = report?.bounds;
      if (!report || !box) return null;
      const { width, height } = report.frame;
      return {
        x: box.x / width,
        y: box.y / height,
        width: box.width / width,
        height: box.height / height,
      };
    },
    async faces(on) {
      const bitmap = await fresh(() => {
        const now = usePhotoStore.getState().photos[photoId] ?? photo;
        const key = on === 'photo' ? 'source' : layerFrameKey(now);
        return renderEngine.frame(photoId, key, { maxSide: FACE_SIDE });
      });
      try {
        return await findFaces(bitmap);
      } finally {
        bitmap.close();
      }
    },
    async bodies() {
      const bitmap = await fresh(() => {
        const now = usePhotoStore.getState().photos[photoId] ?? photo;
        return renderEngine.frame(photoId, layerFrameKey(now), {
          maxSide: FACE_SIDE,
        });
      });
      return findBodies(bitmap);
    },
    async people() {
      const bitmap = await fresh(() => {
        const now = usePhotoStore.getState().photos[photoId] ?? photo;
        // The size the render worker looks for people at, so both number them alike.
        return renderEngine.frame(photoId, layerFrameKey(now), {
          maxSide: PEOPLE_SIDE,
        });
      });
      return findPeople(bitmap);
    },
    trace: (job, settings) =>
      fresh(() => {
        mustDraw(photoId, job.jobs ?? [], { draft: !!document });
        // The worker traces the photo's pixels, so it must have it open.
        void renderEngine.open(photoId, photo.source.blob, photo.sourceBits);
        return tracePixels(photoId, [job, settings], signal);
      }),
    keep: async (picture) => addAsset(await pixelFileOf(picture)),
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
 */
export function commitFlow<R>(photoId: string, flow: Flow<R>): FlowOutcome<R> {
  if (isFlowProblem(flow)) return { done: false, problem: flow };
  let stale = false;
  const result = usePhotoStore.getState().edit(photoId, (now, others) => {
    stale = flow.still?.(now) === false;
    return flow.make(now, others);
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
