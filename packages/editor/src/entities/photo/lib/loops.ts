import {
  type BakePlan,
  loopThrough,
  type PhotoDocument,
  photosShowing,
  withoutLoops,
} from '@photo/doc';
import {
  type AreaJob,
  renderEngine,
  type StepFailure,
  type StepJob,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { msg, translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { usePhotoStore } from '../model/store';

/*
 * Photos that show each other (doc's `loops`): an edit that would make
 * them is told and not made, and what draws a photo's layers leaves out
 * those that make a loop, saying so as of any layer it couldn't draw.
 */

const LOOP = msg(
  'It goes round in a circle: the photo it shows is this one, or shows this one. Remove the layer or choose another photo.',
);

/** The open photos a layer of `photoId` can't show without a loop, itself included. */
export const photosShowingIt = (photoId: string) =>
  photosShowing(usePhotoStore.getState().photos, photoId);

/** Tells the person an edit would make a loop, by the photo it would show; whether it would. */
export function toldLoop(
  photoId: string,
  before: Pick<PhotoDocument, 'steps'>,
  after: Pick<PhotoDocument, 'steps'>,
): boolean {
  const through = loopThrough(before, after, photosShowingIt(photoId));
  if (through === null) return false;
  const name = shortenMiddle(
    usePhotoStore.getState().photos[through]?.name ?? '',
  );
  toast.add({
    type: 'error',
    title: translate('“{name}” can’t be placed here', { name }),
    description:
      through === photoId
        ? translate('A photo can’t show itself.')
        : translate(
            'It already shows this photo, itself or through another one, so they would go round in a circle.',
          ),
  });
  return true;
}

/**
 * The jobs of a document of open photo `photoId` as the worker gets them:
 * those that make a loop off, and said to be not drawn. Every way to the
 * worker takes them from here.
 */
export function drawable(
  photoId: string,
  jobs: StepJob[],
): { jobs: StepJob[]; failed: StepFailure[] } {
  const made = withoutLoops(jobs, photosShowingIt(photoId));
  return {
    jobs: made.jobs,
    failed: made.cut.map((stepId) => ({ stepId, why: LOOP })),
  };
}

const areaDrawable = <Job extends AreaJob>(photoId: string, job: Job): Job => ({
  ...job,
  under: drawable(photoId, job.under).jobs,
});

/** An area of the open photo drawn by the worker (`renderEngine.area`). */
export const drawArea = (photoId: string, job: AreaJob) =>
  renderEngine.area(photoId, areaDrawable(photoId, job));

/** Layers of the open photo drawn into pixels by the worker (`renderEngine.bake`). */
export function drawBake(
  photoId: string,
  plan: BakePlan,
  onFailed?: (failed: StepFailure[]) => void,
) {
  const under = drawable(photoId, plan.under);
  const draw = drawable(photoId, plan.draw);
  // On a clear picture, what is under only gives its size.
  const failed = [...(plan.clear ? [] : under.failed), ...draw.failed];
  if (failed.length) onFailed?.(failed);
  return renderEngine.bake(
    photoId,
    {
      ...plan,
      under: under.jobs,
      draw: draw.jobs,
      ...(plan.area ? { area: areaDrawable(photoId, plan.area) } : {}),
    },
    onFailed,
  );
}
