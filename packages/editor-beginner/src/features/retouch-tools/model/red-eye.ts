import {
  type EyePlace,
  type EyeSettings,
  type EyesOf,
  eyesOf,
  type FlowProblem,
  redEyeFlow,
  redEyeStep,
  removeStep,
  unmarkEye,
} from '@photo/doc';
import {
  commitFlow,
  findSeen,
  layerFrame,
  msg,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '@photo/editor';
import { create } from 'zustand';

import { say } from '../../../shared/lib/say';
import { selectedLayer } from '../../../shared/model/layer-values';

/*
 * The eyes a flash lit, pressed one by one or found on the faces: each a
 * mark on one layer, one undo. What is pressed is looked at in the order it
 * was; it is seen where it was until its pupil is found.
 */

type Settings = EyeSettings & {
  /** Whose eyes the next press is for. */
  kind: EyesOf;
  /** What was pressed and is being looked at, by photo. */
  waits: Readonly<Record<string, readonly EyePlace[] | undefined>>;
  /** The eye pressed last, or its mark. */
  picked: { photoId: string; stepId: string; index: number } | null;
};

export const FIRST: EyeSettings = { pupil: 50, darken: 50, catchlight: true };

export const useRedEye = create<Settings>(() => ({
  ...FIRST,
  kind: 'red',
  waits: {},
  picked: null,
}));

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** Taken up, the tool is for the eyes of the layer selected. */
export function takeRedEye(photoId: string) {
  const photo = photoOf(photoId);
  const { selection } = photo ?? {};
  useRedEye.setState({ picked: null });
  if (!photo || selection?.kind !== 'step') return;
  for (const kind of ['red', 'pet'] as const) {
    if (redEyeStep(photo, kind)?.id === selection.stepId) {
      useRedEye.setState({ kind });
    }
  }
}

const setWaits = (
  photoId: string,
  change: (waits: readonly EyePlace[]) => readonly EyePlace[],
) =>
  useRedEye.setState(({ waits }) => ({
    waits: { ...waits, [photoId]: change(waits[photoId] ?? []) },
  }));

function sayWhy({ problem }: FlowProblem | { problem: 'changed' }) {
  const { kind } = useRedEye.getState();
  if (problem === 'already') {
    say(
      msg('That eye is fixed already'),
      msg('Press its ring to take it off.'),
    );
  } else if (problem === 'no-face') {
    say(msg('No face was found'), msg('Press each eye instead.'));
  } else if (problem === 'changed') {
    say(msg('The layers changed meanwhile'), msg('Press it again.'));
  } else if (kind === 'pet') {
    say(
      msg('No shine was found there'),
      msg('Drag a circle over the whole pupil.'),
    );
  } else {
    say(
      msg('No red was found there'),
      msg('Drag a circle over the whole pupil, or choose Pet for an animal.'),
    );
  }
}

async function mark(photoId: string, at: readonly EyePlace[] | 'faces') {
  const photo = photoOf(photoId);
  if (!photo) return;
  const { kind, pupil, darken, catchlight } = useRedEye.getState();
  const set = redEyeStep(photo, kind)
    ? undefined
    : { pupil, darken, catchlight };
  const flow = await redEyeFlow(photo, { kind, at, set }, photoPorts(photoId));
  const outcome = commitFlow(photoId, flow);
  if (!outcome.done) return sayWhy(outcome.problem);
  const { stepId, eyes } = outcome.result;
  const [index] = eyes.slice(-1);
  useRedEye.setState({ picked: { photoId, stepId, index } });
}

/** One after another: the second eye goes on the layer of the first. */
let last: Promise<unknown> = Promise.resolve();

/** Looks for the pupil where a hand pressed, `r` px of the photo round it when it drew a circle. */
export function pressEye(photoId: string, place: EyePlace) {
  setWaits(photoId, (waits) => [...waits, place]);
  last = last
    .then(() => mark(photoId, [place]))
    .catch((error: unknown) => {
      console.warn(error);
      say(msg('That couldn’t be looked at'), msg('Press it again.'));
    })
    .finally(() =>
      setWaits(photoId, (waits) => waits.filter((each) => each !== place)),
    );
}

/** Fixes the red in the eyes of every face on the photo. */
export const markFaces = (photoId: string) =>
  findSeen(
    photoId,
    'eyes',
    async (photo) => {
      const { kind, pupil, darken, catchlight } = useRedEye.getState();
      const set = redEyeStep(photo, kind)
        ? undefined
        : { pupil, darken, catchlight };
      return redEyeFlow(photo, { kind, at: 'faces', set }, photoPorts(photoId));
    },
    (flow) => {
      const outcome = commitFlow(photoId, flow);
      if (!outcome.done) sayWhy(outcome.problem);
    },
  );

/** Takes the picked eye's mark off. Whether there was one. */
export function removeEye(photoId: string): boolean {
  const { picked } = useRedEye.getState();
  if (picked?.photoId !== photoId) return false;
  usePhotoStore
    .getState()
    .edit(photoId, (now) => unmarkEye(now, picked.stepId, picked.index));
  useRedEye.setState({ picked: null });
  return true;
}

/** Takes all eyes of a layer back: one undo. */
export function removeEyes(photoId: string, stepId: string) {
  usePhotoStore.getState().edit(photoId, (now) => {
    const gone = removeStep(
      now,
      now.steps.findIndex(({ id }) => id === stepId),
    );
    return gone && { ...gone, label: 'Take back red eyes' };
  });
  useRedEye.setState({ picked: null });
}

/** Sets how all eyes on the layer are, and the ones to come. */
export function setEyes(photo: Photo, set: Partial<EyeSettings>) {
  useRedEye.setState(set);
  const step = redEyeStep(photo, useRedEye.getState().kind);
  if (step) selectedLayer(photo, step).set(set);
}

/** The layer the tool is on, its eyes, and which of them is picked. */
export function useEyes(photo: Photo) {
  const kind = useRedEye((s) => s.kind);
  const picked = useRedEye((s) => s.picked);
  const step = redEyeStep(photo, kind);
  const eyes = step ? eyesOf(step) : [];
  const index =
    picked?.stepId === step?.id && picked && eyes[picked.index]
      ? picked.index
      : null;
  return { kind, step, eyes, index, frame: layerFrame(photo) };
}
