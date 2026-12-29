import { listedAs } from '@photo/doc';
import { type KeyCommand, msg, usePhotoStore } from '@photo/editor';
import { create } from 'zustand';

import { showColumnForLayer, showTab, useColumn, windowLayout } from './column';

type ListState = {
  /** The layer whose name is being typed in the list. */
  naming: string | null;
  /** A finger picks several: each press adds a row, or takes it away. */
  several: boolean;
  /** The list has all of the column, to put many layers in order. */
  tall: boolean;
};

/** How the layers' list is being used. */
export const useLayerList = create<ListState>(() => ({
  naming: null,
  several: false,
  tall: false,
}));

/** Types a layer's name where it is listed: the list comes up for it. */
export function nameLayerInList(photoId: string, id: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  showTab('layers');
  if (windowLayout() === 'phone') useColumn.setState({ stack: true });
  else showColumnForLayer();
  useLayerList.setState({ naming: listedAs(photo, id) });
}

export const endNaming = () => useLayerList.setState({ naming: null });

/** The key that asks for it. */
export const RENAME_KEY: KeyCommand = {
  id: 'layer.rename',
  what: msg('Rename'),
  keys: ['f2'],
};
/** And the one that looks for layers. */
export const FIND_KEY: KeyCommand = {
  id: 'layer.find',
  what: msg('Find layers'),
  keys: ['alt+shift+mod+f'],
};
