import { type Collection, type GeoPoint, isSmart } from '@photo/doc';

/** A place kept: a smart collection of what is near somewhere, and nothing more. */
export const keptPlace = (
  collection: Collection,
): (GeoPoint & { km: number }) | null =>
  isSmart(collection) &&
  collection.smart.near &&
  Object.keys(collection.smart).every(
    (key) => key === 'near' || key === 'match',
  )
    ? collection.smart.near
    : null;
