import { type AreaUses, featureTargets, layerName } from '@photo/doc';
import {
  cropSelected,
  maskGoesOn,
  msg,
  type Photo,
  pressFeature,
  sendSelection,
  type Translate,
  translate,
} from '@photo/editor';
import { showColumnForLayer } from '../../../shared/model/column';
import { pasteHere } from '../../../shared/model/copying';
import { lookAt } from '../../../shared/model/stage/looking';
import { moveSelected } from '../../../shared/model/stage/moving';
import { openForm } from '../../../shared/model/stage/opened-view';
import {
  pressAdjust,
  pressBackground,
  pressCopy,
  pressErase,
  sayDone,
  showMade,
} from '../../../shared/model/tools/area-work';
import { usePaint } from '../../../shared/model/tools/paint';
import { usePathLook } from '../../../shared/model/tools/path-look';

/*
 * What can be done with a selection by a press, the four done most first.
 * What makes a layer whose values are next puts the tool down and shows
 * them; what is done again and again (erase, crop, the background) leaves
 * the hand and the layer as they are. The selection stays whatever is done.
 */

export type Work = {
  id:
    | 'fill'
    | 'erase'
    | 'move'
    | 'adjust'
    | 'mask'
    | 'layer'
    | 'background'
    | 'crop'
    | 'stroke'
    | 'path'
    | 'paste-inside'
    | 'paste-outside';
  name: string;
  /** The same, where four stand in a row. */
  short?: string;
  /** What it does, where it isn't plain from its name. */
  about?: (photo: Photo, t: Translate) => string;
  /** Why it can't be done now; what a press says for itself. */
  off?: (photo: Photo, uses: AreaUses | null) => boolean;
  press: (photoId: string) => unknown;
  /** Only there while something is copied. */
  pastes?: true;
};

/** The layer a mask would go on, by its name. */
function maskedName(photo: Photo): string | null {
  if (!maskGoesOn(photo)) return null;
  const { layer } = featureTargets(photo);
  const step = photo.steps.find(({ id }) => id === layer?.stepId);
  return step ? layerName(photo, step) : null;
}

/** Opens what one asks for, over the values of what is selected. */
function askFor(photoId: string, feature: 'fill-area' | 'stroke-area') {
  lookAt(photoId, { kind: 'area' });
  openForm(photoId, feature);
  showColumnForLayer();
}

const isBlank = (use: { held?: string } | undefined) => use?.held === 'blank';

export const WORKS: readonly Work[] = [
  {
    id: 'fill',
    name: msg('Fill'),
    press: (photoId) => askFor(photoId, 'fill-area'),
  },
  {
    id: 'erase',
    name: msg('Erase'),
    off: (_, uses) => isBlank(uses?.erase),
    press: (photoId) => pressErase(photoId),
  },
  {
    id: 'adjust',
    name: msg('Adjust only here'),
    short: msg('Adjust'),
    press: async (photoId) => {
      if (await pressAdjust(photoId)) showMade(photoId);
    },
  },
  {
    id: 'mask',
    name: msg('As mask'),
    about: (photo, t) => {
      const name = maskedName(photo);
      return name
        ? t('Makes it the mask of ‘{name}’', { name: t(name) })
        : t('Select a layer to make this its mask.');
    },
    off: (photo) => maskGoesOn(photo) === null,
    press: async (photoId) => {
      if (await sendSelection(photoId, 'mask')) showMade(photoId);
    },
  },
  {
    id: 'layer',
    name: msg('As new layer'),
    press: async (photoId) => {
      if (await pressCopy(photoId)) showMade(photoId);
    },
  },
  {
    id: 'move',
    name: msg('Move or copy'),
    about: (_, t) =>
      t('Moves it in the photo, and fills where it was from around it.'),
    off: (_, uses) => isBlank(uses?.erase),
    press: (photoId) => moveSelected(photoId),
  },
  {
    id: 'background',
    name: msg('Remove background'),
    off: (_, uses) => isBlank(uses?.background),
    press: (photoId) => pressBackground(photoId),
  },
  {
    id: 'crop',
    name: msg('Crop'),
    press: async (photoId) => {
      if (await cropSelected(photoId)) {
        sayDone(translate('Cropped to what is selected.'));
      }
    },
  },
  {
    id: 'stroke',
    name: msg('Stroke'),
    press: (photoId) => askFor(photoId, 'stroke-area'),
  },
  {
    id: 'path',
    name: msg('As path'),
    about: (_, t) => t('Its edge as a line of few points, to edit.'),
    press: async (photoId) => {
      const { width } = usePathLook.getState();
      const { color } = usePaint.getState();
      if (await pressFeature(photoId, 'path-from-area', { width, color })) {
        showMade(photoId);
      }
    },
  },
  {
    id: 'paste-inside',
    name: msg('Paste inside'),
    pastes: true,
    press: (photoId) => pasteHere(photoId, 'inside'),
  },
  {
    id: 'paste-outside',
    name: msg('Paste outside'),
    pastes: true,
    press: (photoId) => pasteHere(photoId, 'outside'),
  },
];

/** Does one of them, for its key. */
export const pressWork = (photoId: string, id: Work['id']) =>
  void WORKS.find((work) => work.id === id)?.press(photoId);
