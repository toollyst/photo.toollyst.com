import {
  groundOf,
  isStepLocked,
  metersOf,
  ownStepOf,
  setGround,
  sizeTo,
} from '@photo/doc';
import {
  findGround,
  layerFrame,
  type Photo,
  stopFinding,
  useFinding,
  usePhotoStore,
} from '@photo/editor';
import type { Rect } from '@photo/engine';
import type { UnitOf } from '@photo/ui-fields';
import { create } from 'zustand';

import { triedHeld } from '../../../shared/model/tools/held';

/** The layer whose real size is looked at, its horizon on the photo; and how tall each was last said to be, in meters. */
export const useRealSize = create<{
  layerId: string | null;
  asked: Readonly<Record<string, number>>;
}>(() => ({ layerId: null, asked: {} }));

/** Shows it for a layer, the ground found the first time; or puts it away. */
export function showRealSize(photo: Photo, layerId: string | null) {
  useRealSize.setState({ layerId });
  if (layerId && !groundOf(photo)) void findGround(photo.id, layerId);
  if (!layerId && useFinding.getState().now?.thing === 'ground') stopFinding();
}

/** A layer made so tall, where it stands. */
export function makeTall(
  photo: Photo,
  layerId: string,
  box: Rect,
  meters: number,
) {
  const board = ownStepOf(photo, layerId);
  if (board && isStepLocked(photo, board)) return triedHeld();
  useRealSize.setState(({ asked }) => ({
    asked: { ...asked, [layerId]: meters },
  }));
  usePhotoStore
    .getState()
    .edit(photo.id, (now) =>
      sizeTo(now, layerId, box, meters, layerFrame(photo)),
    );
}

export const putGround = (
  photo: Photo,
  change: { horizon?: number; camera?: number },
) =>
  usePhotoStore
    .getState()
    .edit(photo.id, (now) => setGround(now, change, layerFrame(photo)));

/** How tall a layer stands there now, in meters; null in the air. */
export const tallNow = (photo: Photo, box: Rect): number | null => {
  const ground = groundOf(photo);
  return ground && metersOf(ground, box, layerFrame(photo));
};

/** Meters as they are said: to a centimeter up to ten, then more roundly. */
export const roundMeters = (meters: number): number => {
  const places = meters < 10 ? 2 : meters < 100 ? 1 : 0;
  return Number(meters.toFixed(places));
};

const FOOT = 0.3048;
const UNITS: Record<string, number> = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  km: 1000,
  ft: FOOT,
  "'": FOOT,
  '′': FOOT,
  in: FOOT / 12,
  '"': FOOT / 12,
  '″': FOOT / 12,
};

/** One number with its unit, in meters. */
export const unitMeters: UnitOf = (value, unit) =>
  unit in UNITS ? value * UNITS[unit] : null;

/** A length said with its unit, or in feet and inches ("170 cm", 5'7"), in meters; null for a number alone. */
export function readMeters(text: string): number | null {
  const parts = [
    ...text.toLowerCase().matchAll(/([\d.]+)\s*(mm|cm|km|m|ft|in|['′"″])/g),
  ];
  if (!parts.length) return null;
  const rest = parts.reduce(
    (left, [part]) => left.replace(part, ''),
    text.toLowerCase(),
  );
  // What is left is the inches of 5'7, or nothing.
  const inches = rest.trim();
  if (inches && !(/^[\d.]+$/.test(inches) && UNITS[parts[0][2]] === FOOT)) {
    return null;
  }
  const meters =
    parts.reduce((sum, [, n, unit]) => sum + Number(n) * UNITS[unit], 0) +
    Number(inches || 0) * (FOOT / 12);
  return Number.isFinite(meters) ? meters : null;
}
