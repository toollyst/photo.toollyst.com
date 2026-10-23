import {
  type Flow,
  type Traced,
  type TraceRequest,
  traceFlow,
} from '@photo/doc';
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
 * `logo`, `sketch` or `photo`; `colors` the most colors (2–32, not for
 * `sketch`). The tracer loads from the CDN the first time. The new layer
 * and its paths, or null when nothing was added (a toast says why).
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
  } catch {
    toast.add({
      type: 'error',
      title: translate('Could not trace the image'),
      description: translate(
        'The image tracer did not load. Check the connection and try again.',
      ),
    });
    return null;
  }
  const outcome = commitFlow(photoId, flow);
  if (outcome.done) return outcome.result;
  if (toldChanged(outcome)) return null;
  const why = outcome.problem.problem;
  toast.add(
    why === 'too-detailed'
      ? {
          title: translate('Too detailed to trace'),
          // A grainy scan traces into specks: smoothing it first helps.
          description: translate(
            request.preset === 'photo'
              ? 'Try fewer colors or the Logo preset, or smooth the picture first.'
              : request.preset === 'logo'
                ? 'Try fewer colors, or smooth the picture first.'
                : 'Smooth the picture first, so its grain is not traced.',
          ),
        }
      : why === 'empty' || why === 'nothing'
        ? { title: translate('Nothing to trace') }
        : { title: translate('Nothing changed') },
  );
  return null;
}
