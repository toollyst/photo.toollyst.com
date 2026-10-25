import {
  type Flow,
  type Traced,
  type TraceRequest,
  traceFlow,
} from '@photo/doc';
import { isTraceStopped, TRACER_UNAVAILABLE } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/**
 * Image Trace: the photo as it shows, or one layer alone (`from`), traced
 * into filled vector shapes on a new layer on top (one undo). `preset` is
 * `logo`, `sketch` or `photo`; `colors` the most colors (two or more, not
 * for `sketch`). The tracer loads from the CDN the first time; the toast of
 * a slow trace can stop it. The new layer and its paths, or null when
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
      description:
        error instanceof Error && error.message === TRACER_UNAVAILABLE
          ? translate(
              'The image tracer did not load. Check the connection and try again.',
            )
          : translate('The image tracer stopped before it was done.'),
    });
    return null;
  }
  const outcome = commitFlow(photoId, flow);
  if (outcome.done) {
    const { skipped } = outcome.result;
    if (skipped.length) {
      toast.add({
        type: 'info',
        title: translate('Some of the trace did not come in'),
        description: skipped.map((part) => translate(part)).join(' · '),
        timeout: 8000,
      });
    }
    return outcome.result;
  }
  if (toldChanged(outcome)) return null;
  const why = outcome.problem.problem;
  toast.add(
    why === 'empty' || why === 'nothing'
      ? { title: translate('Nothing to trace') }
      : { title: translate('Nothing changed') },
  );
  return null;
}
