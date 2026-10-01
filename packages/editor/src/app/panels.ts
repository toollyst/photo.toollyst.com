import { registerPanels } from '../shared/panels';
import { canvasPanel } from '../widgets/photo-canvas';
import { photosPanel } from '../widgets/photos-panel';
import { quickPanel } from '../widgets/quick-view';
import { samplesPanel } from '../widgets/samples-gallery';
import { propertiesPanel } from '../widgets/settings-panel';
import { layersPanel } from '../widgets/steps-panel';
import { toolsPanel } from '../widgets/tools-panel';

// The workspace's panels, one line each, in the order of the Windows menu,
// the phone's tabs and the shortcuts list. A new panel is its definition and
// a line here.
registerPanels([
  photosPanel,
  canvasPanel,
  layersPanel,
  toolsPanel,
  propertiesPanel,
  quickPanel,
  samplesPanel,
]);
