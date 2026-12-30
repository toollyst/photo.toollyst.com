import {
  type CopiedEffects,
  changeLayerEffects,
  copyLayerEffects,
  type EffectAt,
  type LayerEffectsChange,
  layerEffects,
} from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import { create } from 'zustand';

type OpenEffect = EffectAt & { photoId: string; id: string };

/** Which effect is open in the column, whose handles are on the photo; and what was copied. */
export const useEffects = create<{
  open: OpenEffect | null;
  copied: CopiedEffects | null;
}>(() => ({ open: null, copied: null }));

export const openEffect = (open: OpenEffect | null) =>
  useEffects.setState({ open });

/** Changes the effects of layers, by their ids or those of things on them. */
export const doEffects = (
  photoId: string,
  ids: readonly string[],
  change: LayerEffectsChange,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => changeLayerEffects(photo, ids, change));

export function copyEffectsOf(photo: Photo, id: string) {
  const copied = copyLayerEffects(photo, id);
  if (copied) useEffects.setState({ copied });
}

/** The open effect of layer `id`, when it is there still. */
export function useOpenEffect(photo: Photo, id: string | undefined) {
  const open = useEffects((s) => s.open);
  if (!open || !id || open.photoId !== photo.id || open.id !== id) return null;
  const effect = layerEffects(photo, id)?.list.find(
    (each) => each.effect === open.effect && each.at === open.at,
  );
  return effect ?? null;
}
