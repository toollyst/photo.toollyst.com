import { groupChain, type PhotoDocument, snapSceneOf } from '@photo/doc';
import type { Size, SnapScene } from '@photo/engine';
import { create } from 'zustand';

import { settings } from '../../../shared/platform';
import { pictureAspect } from '../lib/frame';
import { lettersOn } from './letter-lines';

/*
 * What is shown round the photo to measure and line up by: how a person
 * works, the same for every photo and kept on this device, so turning one on
 * is no edit to undo. The guides themselves are the photo's.
 */

const KEY = 'toollyst:stage-aids';

export type StageAids = {
  /** Rulers along the top and the left of the stage. */
  rulers: boolean;
  /** The photo's guides: hidden, nothing snaps to them either. */
  guides: boolean;
  /** Guides stay where they are whatever is dragged. */
  locked: boolean;
  /** Where the camera focused. */
  focus: boolean;
};

const NONE: StageAids = {
  rulers: false,
  guides: true,
  locked: false,
  focus: false,
};

export const useStageAids = create<StageAids>(() => NONE);

/** Reads them, once a stage is on the page. */
export function readStageAids() {
  try {
    const read = JSON.parse(settings().get(KEY) ?? '{}');
    const next = { ...NONE };
    for (const key of Object.keys(NONE) as (keyof StageAids)[]) {
      if (typeof read?.[key] === 'boolean') next[key] = read[key];
    }
    useStageAids.setState(next);
  } catch {
    // Settings are off, or were written by hand.
  }
}

export function setStageAids(change: Partial<StageAids>) {
  useStageAids.setState(change);
  try {
    settings().set(KEY, JSON.stringify(useStageAids.getState()));
  } catch {
    // They stay for as long as the window does.
  }
}

/** What a thing dragged on the photo lands on, as the stage shows it: no guide that is hidden. Null when nothing snaps. */
export function shownScene(
  photo: PhotoDocument,
  canvas: Size,
  moving: readonly string[] = [],
): SnapScene | null {
  const scene = snapSceneOf(photo, canvas, moving, pictureAspect);
  if (!scene) return null;
  const going = new Set(moving);
  const letters = lettersOn(
    photo,
    canvas,
    (step) =>
      going.has(step.id) ||
      groupChain(photo.groups, step.groupId).some((id) => going.has(id)),
  );
  return {
    ...scene,
    ...(letters.length ? { letters } : {}),
    ...(useStageAids.getState().guides ? {} : { guides: [], slants: [] }),
  };
}
