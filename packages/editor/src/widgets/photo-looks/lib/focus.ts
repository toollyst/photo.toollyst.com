import {
  type FileFocus,
  type FocusPlace,
  focusNow,
  type PhotoDocument,
  readDocument,
} from '@photo/doc';
import type { Size } from '@photo/engine';

import { photoOrigin, usePhotoStore } from '../../../entities/photo';
import {
  inWorkTurn,
  readWorkDocument,
  readWorkRecordOf,
} from '../../../entities/work';
import { fileFocus } from '../../../shared/lib/file-focus';
import { fileOf } from './source';

/** Where a photo was focused, in shares of it as it is now. */
export type PhotoFocus = Pick<FileFocus, 'places' | 'sure'>;

const seen = async (
  file: File,
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  source?: Size,
): Promise<PhotoFocus | null> => {
  const focus = await fileFocus(file);
  const places: FocusPlace[] = focus ? focusNow(photo, focus, source) : [];
  return focus && places.length ? { places, sure: focus.sure } : null;
};

/** Where an open photo's camera focused, on it as it is edited; null when its file doesn't say. */
export async function openFocus(id: string): Promise<PhotoFocus | null> {
  const photo = usePhotoStore.getState().photos[id];
  const origin = photoOrigin(id);
  return photo && origin?.kind === 'file'
    ? seen(origin.file, photo, photo.source)
    : null;
}

/** As `openFocus`, of any photo kept here, asking the person nothing. */
export async function photoFocus(id: string): Promise<PhotoFocus | null> {
  if (usePhotoStore.getState().photos[id]) return openFocus(id);
  const record = await inWorkTurn(id, () => readWorkRecordOf(id));
  if (record?.source.kind !== 'file' || record.source.project) return null;
  const file = await fileOf(record);
  return record.edited
    ? seen(file, readDocument(await readWorkDocument(id)))
    : seen(file, { steps: [], groups: {} });
}
