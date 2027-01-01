import {
  DEBLUR_TOOL,
  DENOISE_TOOL,
  heldOwn,
  ownStep,
  switchOwn,
} from '@photo/doc';
import { getModels, msg, stopModels, usePhotoStore } from '@photo/editor';
import { create } from 'zustand';

import { triedHeld } from './tools/held';

/*
 * What a model on this device does to the photo itself, turned on and off
 * by a switch: takes its noise out, or its shake. Without the model nothing
 * happens to the photo until that is got.
 */

export type OwnModel = {
  toolId: string;
  /** What it needs on this device. */
  items: readonly string[];
  /** What its switch is called. */
  name: string;
  /** What it is set to as it is first turned on. */
  values: Readonly<Record<string, unknown>>;
};

/** A little of the noise is left, so skin and cloth keep their grain. */
export const AI_NOISE: OwnModel = {
  toolId: DENOISE_TOOL,
  items: ['denoise'],
  name: msg('AI noise reduction'),
  values: { strength: 70 },
};

export const AI_SHAKE: OwnModel = {
  toolId: DEBLUR_TOOL,
  items: ['deblur'],
  name: msg('Shake reduction'),
  values: { strength: 100 },
};

/**
 * The photo one was turned on for while its model isn't here: on once that
 * is. `unseen`: just asked, where to get it not brought into view yet.
 */
type Waiting = { photoId: string; toolId: string; unseen: boolean };
const useWaiting = create<{ now: Waiting | null }>(() => ({ now: null }));

const isFor = (now: Waiting | null, { toolId }: OwnModel, photoId: string) =>
  now?.photoId === photoId && now.toolId === toolId;

export const useOwnModelWaits = (model: OwnModel, photoId: string) =>
  useWaiting(({ now }) => isFor(now, model, photoId));

/** Whether where to get its model is still to be brought into view. */
export const useOwnModelUnseen = (model: OwnModel, photoId: string) =>
  useWaiting(({ now }) => !!now?.unseen && isFor(now, model, photoId));

export const ownModelSeen = () =>
  useWaiting.setState(({ now }) => ({ now: now && { ...now, unseen: false } }));

const isOn = ({ toolId }: OwnModel, photoId: string) => {
  const photo = usePhotoStore.getState().photos[photoId];
  return !!photo && !!ownStep(photo, toolId)?.enabled;
};

function turn({ toolId, values }: OwnModel, photoId: string) {
  useWaiting.setState({ now: null });
  usePhotoStore.getState().edit(photoId, (photo, others) => {
    if (heldOwn(photo, [toolId]).length) {
      triedHeld();
      return null;
    }
    return switchOwn(photo, toolId, { others, values });
  });
}

/**
 * The switch pressed: on or off, one undo, what it is set to kept. Without
 * its model (`here`) nothing happens to the photo until that is got;
 * pressed again, it isn't wanted any more.
 */
export function pressOwnModel(model: OwnModel, photoId: string, here: boolean) {
  if (isOn(model, photoId) || here) return turn(model, photoId);
  if (isFor(useWaiting.getState().now, model, photoId)) {
    return leaveOwnModel(model);
  }
  askOwnModel(model, photoId);
}

/** Wanted for the photo, its model not here: on once that is got, where it is said shown. */
export const askOwnModel = ({ toolId }: OwnModel, photoId: string) =>
  useWaiting.setState({ now: { photoId, toolId, unseen: true } });

/** The model is not to be got after all: as if the switch had not been pressed. */
export function leaveOwnModel({ items }: OwnModel) {
  stopModels(items);
  useWaiting.setState({ now: null });
}

/** Gets the model, then turns it on for the photo that waits, wherever the person is by then. */
export async function getOwnModel(model: OwnModel) {
  if ((await getModels(model.items)) !== 'here') return;
  const { now } = useWaiting.getState();
  if (now && isFor(now, model, now.photoId) && !isOn(model, now.photoId)) {
    turn(model, now.photoId);
  }
}
