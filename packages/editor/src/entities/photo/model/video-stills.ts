import { VIDEO_TOOL } from '@photo/doc';
import { renderEngine } from '@photo/engine';

import { framePng } from '../../../shared/lib/video-frames';
import { useTools } from '../../../shared/tools';
import { addAsset, assetBlob, forgetAssets } from './assets';
import { usePhotoStore } from './store';

/*
 * The picture that stands for a video on the photo is where its clip
 * starts: once that is elsewhere in the file, its end pulled or the clip
 * cut in two, another is put in its place, a part of the edit it was.
 */

/** Which moment of which file a picture is. */
const taken = new Map<string, { video: string; at: number }>();

/** An edit that is still going on isn't followed: so long after the last. */
const SETTLED = 300;

/** Notes a picture just taken of a video. */
export const noteStill = (asset: string, video: string, at: number) =>
  taken.set(asset, { video, at });

type Late = { photoId: string; stepId: string; video: string; at: number };

/** The videos of the open photos whose picture is of another moment than their clip starts at. */
function lateStills(): Late[] {
  return Object.values(usePhotoStore.getState().photos).flatMap((photo) =>
    photo.steps.flatMap((step): Late[] => {
      if (step.toolId !== VIDEO_TOOL) return [];
      const video = String(step.values.video ?? '');
      const asset = String(step.values.asset ?? '');
      const at = Number(step.values.inPoint) || 0;
      if (!video || !asset || !assetBlob(video)) return [];
      const own = taken.get(asset);
      if (!own) {
        // As it was opened it is its clip's.
        noteStill(asset, video, at);
        return [];
      }
      return own.video === video && Math.abs(own.at - at) < 0.02
        ? []
        : [{ photoId: photo.id, stepId: step.id, video, at }];
    }),
  );
}

async function take({ photoId, stepId, video, at }: Late) {
  const blob = assetBlob(video);
  if (!blob) return;
  const file = await renderEngine.openMedia(blob);
  let still: Blob;
  try {
    const picture = await file.still(at);
    still = await framePng(picture);
    picture.close();
  } finally {
    file.close();
  }
  const asset = addAsset(still);
  noteStill(asset, video, at);
  let isPut = false;
  usePhotoStore.getState().keep(photoId, (photo) => {
    const step = photo.steps.find((each) => each.id === stepId);
    // Another by now: that one's is taken next.
    if (step?.values.video !== video) return null;
    if (Math.abs((Number(step.values.inPoint) || 0) - at) >= 0.02) return null;
    isPut = true;
    return {
      label: '',
      steps: photo.steps.map((each) =>
        each === step ? { ...each, values: { ...each.values, asset } } : each,
      ),
      selection: photo.selection,
      result: undefined,
    };
  });
  if (!isPut) forgetAssets([asset]);
}

/** Keeps the pictures of the open photos' videos at where their clips start; returns how to stop. */
export function startVideoStills(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isTaking = false;
  const look = async () => {
    if (isTaking) return;
    if (useTools.getState().following) return later();
    const [first] = lateStills();
    if (!first) return;
    isTaking = true;
    // One that can't be had is not asked for again.
    await take(first).catch(() => {
      const step = usePhotoStore
        .getState()
        .photos[first.photoId]?.steps.find(({ id }) => id === first.stepId);
      noteStill(String(step?.values.asset ?? ''), first.video, first.at);
    });
    isTaking = false;
    void look();
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void look(), SETTLED);
  };
  const stop = usePhotoStore.subscribe((state, before) => {
    if (state.photos === before.photos) return;
    const hasVideo = Object.values(state.photos).some(
      (photo) =>
        photo !== before.photos[photo.id] &&
        photo.steps.some(({ toolId }) => toolId === VIDEO_TOOL),
    );
    if (hasVideo) later();
  });
  return () => {
    stop();
    clearTimeout(timer);
  };
}
