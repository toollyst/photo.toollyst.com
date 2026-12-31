import { selectedThing } from '@photo/doc';
import {
  type HeldTool,
  msg,
  setGroupsOpen,
  usePhotoStore,
} from '@photo/editor';
import { PipetteIcon } from 'lucide-react';
import { showColumnForLayer } from '../../../shared/model/column';
import { DEVELOP_FOLDS } from '../../../shared/model/develop-folds';
import {
  POINT_COLOR_TOOL,
  POINT_PICK,
  useColorView,
} from '../../../shared/model/stage/color-view';
import { lookAt } from '../../../shared/model/stage/looking';
import { PointPickStage } from '../ui/point-pick-stage';

const selectedOn = (photoId: string) =>
  JSON.stringify(usePhotoStore.getState().photos[photoId]?.selection);

/** What was selected as it was taken: it is for that layer. */
let taken: string | undefined;

/**
 * A press on the photo picks the color there: a new one of the photo's, or
 * the one it was taken to pick again (`useColorView`'s `again`, or the layer
 * selected). Then it goes back, and the color's values are there to move.
 */
export const pointColorTool: HeldTool = {
  kind: 'held',
  id: POINT_PICK,
  name: msg('Pick a color on the photo'),
  group: 'color',
  icon: PipetteIcon,
  keys: [],
  on: 'selected',
  Stage: PointPickStage,
  onTake(photoId) {
    taken = selectedOn(photoId);
    const photo = usePhotoStore.getState().photos[photoId];
    if (photo && selectedThing(photo)?.toolId !== POINT_COLOR_TOOL) {
      // Taken from the list of tools, whatever is selected: the photo's.
      lookAt(photoId, { kind: 'photo' });
      setGroupsOpen(DEVELOP_FOLDS, ['point-color'], true);
    }
    showColumnForLayer();
  },
  onPutDown: () => useColorView.setState({ again: null }),
  stays: (photoId) => selectedOn(photoId) === taken,
};
