import { keptOf, type PhotoDocument } from '@photo/doc';

/** A photo (or a draft) as its document: its layers, selection, area and what it keeps beside them. */
export const photoDocument = (photo: PhotoDocument): PhotoDocument => ({
  steps: photo.steps,
  groups: photo.groups,
  selection: photo.selection,
  ...(photo.area ? { area: photo.area } : {}),
  ...keptOf(photo),
});
