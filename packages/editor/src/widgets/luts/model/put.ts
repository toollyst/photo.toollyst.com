import {
  hasBlankBottom,
  isStepLocked,
  type LutPlace,
  lutPlace,
  putLut,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  changeLut,
  keptLut,
  type OpenedLut,
  openKeptLut,
} from '../../../entities/lut';
import {
  assetBlob,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/** Where a LUT goes on the photo as it is then; null: nowhere any more. */
export type LutPlaceOf = (photo: Photo) => LutPlace | null;

/**
 * A kept LUT whole, to put on a photo: one a photo here has already isn't
 * read again. Null when its file isn't where it was.
 */
export async function openLut(
  id: string,
  signal?: AbortSignal,
): Promise<OpenedLut | null> {
  const lut = keptLut(id);
  if (lut && assetBlob(lut.table)) {
    return { lut: { name: lut.name, asset: lut.table }, assets: {} };
  }
  return openKeptLut(id, signal);
}

/** Notes that a kept LUT was put on a photo: it is among those used last. */
export const noteLutUsed = (id: string) =>
  void changeLut(id, { usedAt: Date.now() }).catch(() => {});

/**
 * Puts a LUT on a photo: on the photo itself, or on top of all it shows
 * when there is no photo under its layers; or where `placeOf` says. One
 * undo; edits of one `key` in a row, however far apart, are one. Says when
 * the LUT there is locked.
 */
export async function putLutOn(
  photoId: string,
  { lut, assets }: OpenedLut,
  {
    placeOf,
    key,
    onPut,
  }: {
    placeOf?: LutPlaceOf;
    key?: string;
    /** Told the step's id before anything draws what changed. */
    onPut?: (stepId: string) => void;
  } = {},
): Promise<string | null> {
  const store = usePhotoStore.getState;
  const before = store().photos[photoId];
  if (!before) return null;
  const blank = !placeOf && (await hasBlankBottom(before, photoPorts(photoId)));
  let locked = false;
  const put = store().edit(photoId, (photo) => {
    const place = placeOf ? placeOf(photo) : lutPlace(photo, blank);
    if (!place) return null;
    if ('stepId' in place) {
      const { stepId } = place;
      const step = photo.steps.find(({ id }) => id === stepId);
      locked = isStepLocked(photo, step);
    }
    const edit = putLut(photo, lut, place);
    return (
      edit && {
        ...edit,
        assets,
        ...(key ? { key, mergeAnyTime: true as const } : {}),
      }
    );
  });
  if (put) onPut?.(put);
  if (locked) {
    toast.add({
      type: 'info',
      title: translate('The LUT on this photo is locked'),
      description: translate('Unlock its layer to change it.'),
    });
  }
  return put ?? null;
}
