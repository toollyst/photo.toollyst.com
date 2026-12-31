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
  COLOR_PULL,
  GRAY_TOOL,
  MIXER_TOOL,
  useColorView,
} from '../../../shared/model/stage/color-view';
import { lookAt } from '../../../shared/model/stage/looking';
import { ColorPullStage } from '../ui/color-pull-stage';

const selectedOn = (photoId: string) =>
  JSON.stringify(usePhotoStore.getState().photos[photoId]?.selection);

/** What was selected as it was taken: it is for that layer. */
let taken: string | undefined;

/**
 * A press on the photo takes the color there, and dragging up or down moves
 * what was picked of it (its hue, its strength, how light it is) wherever
 * the photo has it: in the mixer the column shows, the photo's or the layer
 * selected, or in its black & white. It stays in hand for the next, until
 * something else is selected.
 */
export const colorPullTool: HeldTool = {
  kind: 'held',
  id: COLOR_PULL,
  name: msg('Drag a color on the photo'),
  group: 'color',
  icon: CrosshairIcon,
  keys: [],
  on: 'selected',
  Stage: ColorPullStage,
  onTake(photoId) {
    taken = selectedOn(photoId);
    const photo = usePhotoStore.getState().photos[photoId];
    const tool = photo && selectedThing(photo)?.toolId;
    if (tool !== MIXER_TOOL && tool !== GRAY_TOOL) {
      // Taken from the list of tools, whatever is selected: the photo's.
      lookAt(photoId, { kind: 'photo' });
      setGroupsOpen(DEVELOP_FOLDS, ['mixer'], true);
    }
    showColumnForLayer();
  },
  onPutDown: () => useColorView.setState({ moving: [] }),
  stays: (photoId) => selectedOn(photoId) === taken,
};
