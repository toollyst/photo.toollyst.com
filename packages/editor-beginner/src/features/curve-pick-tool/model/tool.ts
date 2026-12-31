import { selectedThing } from '@photo/doc';
import {
  type HeldTool,
  msg,
  setGroupsOpen,
  usePhotoStore,
} from '@photo/editor';
import { CrosshairIcon } from 'lucide-react';

import { showColumnForLayer } from '../../../shared/model/column';
import { DEVELOP_FOLDS } from '../../../shared/model/develop-folds';
import {
  CURVE_LAYER,
  CURVE_PICK,
  showCurve,
  useCurveView,
} from '../../../shared/model/stage/curve-view';
import { lookAt } from '../../../shared/model/stage/looking';
import { CurvePickStage } from '../ui/curve-pick-stage';

const selectedOn = (photoId: string) =>
  JSON.stringify(usePhotoStore.getState().photos[photoId]?.selection);

/** What was selected as it was taken: it is for that curve. */
let taken: string | undefined;

/**
 * A press on the photo takes that tone on the curve the column shows, the
 * photo's or the curve layer selected, and dragging up or down makes it
 * lighter or darker. It stays in hand for the next, until something else
 * is selected.
 */
export const curvePickTool: HeldTool = {
  kind: 'held',
  id: CURVE_PICK,
  name: msg('Pick a tone on the photo'),
  group: 'color',
  icon: CrosshairIcon,
  keys: [],
  on: 'selected',
  Stage: CurvePickStage,
  onTake(photoId) {
    taken = selectedOn(photoId);
    const photo = usePhotoStore.getState().photos[photoId];
    if (photo && selectedThing(photo)?.toolId !== CURVE_LAYER) {
      // Taken from the list of tools, whatever is selected: the photo's.
      lookAt(photoId, { kind: 'photo' });
      setGroupsOpen(DEVELOP_FOLDS, ['curve'], true);
    }
    showColumnForLayer();
    if (useCurveView.getState().view === 'ranges') showCurve('rgb');
  },
  onPutDown: () => useCurveView.setState({ mark: null }),
  stays: (photoId) => selectedOn(photoId) === taken,
};
