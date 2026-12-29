import {
  addTrace,
  type Flow,
  type Traced,
  type TraceRequest,
  traceFlow,
  traceJob,
} from '@photo/doc';
import {
  isTraceStopped,
  type StopSignal,
  type TracedPicture,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  layerFrame,
  type Photo,
  photoPorts,
  toldChanged,
  traceShapes,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/**
 * Image Trace: the photo as it shows, or one layer alone (`from`), traced
 * into filled vector shapes on a new layer on top (one undo), as its
 * settings say. The toast of a slow trace can stop it. The new layer and its paths, or null when
 * nothing was added (a toast says why).
 */
export async function tracePhoto(
  photoId: string,
  request: TraceRequest,
): Promise<Traced | null> {
  const before = usePhotoStore.getState().photos[photoId];
  if (!before) return null;
  let flow: Flow<Traced>;
  try {
    flow = await traceFlow(before, request, photoPorts(photoId));
  } catch (error) {
    // Stopped (Cancel): the window's toast said so.
    if (isTraceStopped(error)) return null;
    toast.add({
      type: 'error',
      title: translate('Could not trace the image'),
      description: translate('The image tracer stopped before it was done.'),
    });
    return null;
  }
  const outcome = commitFlow(photoId, flow);
  if (outcome.done) return outcome.result;
  if (toldChanged(outcome)) return null;
  const why = outcome.problem.problem;
  toast.add(
    why === 'empty' || why === 'nothing'
      ? { title: translate('Nothing to trace') }
      : { title: translate('Nothing changed') },
  );
  return null;
}

/**
 * What `tracePhoto` would put on the photo, not put on it yet: a screen
 * looks at it first (`tracedLook`) and puts the very same (`putTrace`).
 * Null when there is nothing to trace; throws when it is stopped.
 */
export async function shapesOfPhoto(
  photoId: string,
  { from, ...settings }: TraceRequest,
  options: {
    signal?: StopSignal;
    /** What it is doing, in English: say it with `t`. */
    status?: (message: string) => void;
  } = {},
): Promise<TracedPicture | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  const job = photo && traceJob(photo, from);
  return job ? traceShapes(photoId, job, settings, options) : null;
}

/** The photo's layers with a trace on them. */
export function tracedLook(photo: Photo, traced: TracedPicture) {
  const edit = addTrace(photo, traced, layerFrame(photo));
  return edit && { steps: edit.steps, groups: edit.groups ?? photo.groups };
}

/** Puts a trace on the photo as a layer of its own, one undo; null when there is nothing in it. */
export const putTrace = (
  photoId: string,
  traced: TracedPicture,
): Traced | null =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => addTrace(now, traced, layerFrame(now))) ?? null;
