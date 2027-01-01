import {
  askExport,
  askMerge,
  askPages,
  askPaste,
  copyEdits,
  copyShown,
  msg,
  openAsLayers,
  pastePrevious,
  pressFeature,
  RESELECT_KEY,
  reselect,
  saveProject,
  usePhotoStore,
} from '@photo/editor';

import { pressWork } from '../../../features/area-work';
import { turnGray } from '../../../features/develop';
import { pressTool } from '../../../shared/lib/photo-layers';
import { say } from '../../../shared/lib/say';
import { NEXT_TOOL_KEY, nextToolOf } from '../../../shared/lib/tool-order';
import {
  showColumnForLayer,
  showTab,
  useColumn,
  windowLayout,
} from '../../../shared/model/column';
import { pasteKeyed } from '../../../shared/model/copying';
import {
  EDITS_KEYS,
  FILL_KEY,
  PASTE_KEYS,
  PHOTO_ONLY_KEYS,
} from '../../../shared/model/edits-keys';
import { FIND_KEY } from '../../../shared/model/layer-list';
import {
  CLIPPING_KEY,
  flipClipping,
  useClipping,
} from '../../../shared/model/stage/clipping';
import { openFinding } from '../../../widgets/layer-stack';

function findLayers() {
  showTab('layers');
  if (windowLayout() === 'phone') useColumn.setState({ stack: true });
  else showColumnForLayer();
  openFinding();
}

/** What a command of the photo does, whatever is selected: its key's, and its name's. */
export const KEY_RUNS: Readonly<Record<string, (photoId: string) => unknown>> =
  {
    [EDITS_KEYS.copy.id]: (id) => copyEdits(id),
    [EDITS_KEYS.paste.id]: (id) => askPaste([id]),
    [EDITS_KEYS.previous.id]: pastePrevious,
    [EDITS_KEYS.export.id]: (id) => askExport([id]),
    [EDITS_KEYS.pages.id]: (id) => askPages([id]),
    [EDITS_KEYS.merge.id]: () => askMerge(usePhotoStore.getState().tabs),
    [EDITS_KEYS.layers.id]: () => {
      const { tabs } = usePhotoStore.getState();
      if (tabs.length > 1) void openAsLayers(tabs);
    },
    [PASTE_KEYS.shown.id]: (id) => copyShown(id),
    [PASTE_KEYS.inside.id]: (id) => pasteKeyed(id, 'inside'),
    [PASTE_KEYS.outside.id]: (id) => pasteKeyed(id, 'outside'),
    [PASTE_KEYS.under.id]: (id) => pasteKeyed(id, 'under'),
    [PASTE_KEYS.pages.id]: (id) => pasteKeyed(id, 'pages'),
    [PHOTO_ONLY_KEYS.auto.id]: (id) => pressFeature(id, 'auto-settings'),
    [PHOTO_ONLY_KEYS.white.id]: (id) =>
      pressFeature(id, 'auto-settings', { parts: ['white-balance'] }),
    [PHOTO_ONLY_KEYS.gray.id]: turnGray,
    [CLIPPING_KEY.id]: () => {
      flipClipping();
      // With nothing lost, or a layer’s values shown, nothing else tells.
      const { shadows } = useClipping.getState();
      say(
        shadows
          ? msg('Lost shadows and highlights are marked')
          : msg('Lost shadows and highlights are not marked'),
      );
    },
    [PHOTO_ONLY_KEYS.save.id]: (id) => saveProject(id),
    [PHOTO_ONLY_KEYS.saveAs.id]: (id) => saveProject(id, { as: true }),
    [RESELECT_KEY.id]: (id) => {
      if (!reselect(id) && !usePhotoStore.getState().photos[id]?.area) {
        say(msg('There is no earlier selection'));
      }
    },
    [FILL_KEY.id]: (id) => {
      if (usePhotoStore.getState().photos[id]?.area) pressWork(id, 'fill');
    },
    [NEXT_TOOL_KEY.id]: (id) => {
      const next = nextToolOf(id);
      if (next) pressTool(id, next);
    },
    [FIND_KEY.id]: findLayers,
  };
