import {
  byDepth,
  depthBlurFlow,
  depthFocusFlow,
  depthJob,
  type Edit,
  type Flow,
  type FocusOn,
  type PhotoDocument,
  type Step,
} from '@photo/doc';
import {
  type AnswerJob,
  type AreaAnswer,
  type DepthFocus,
  type DepthSpan,
  type KeptAnswer,
  renderEngine,
  sameData,
  spanOf,
} from '@photo/engine';
import { useEffect, useRef, useState } from 'react';

import {
  areaAnswer,
  commitFlow,
  type Photo,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { useTools } from '../../../shared/tools';
import { findFlow } from './find';

/*
 * How far the things in a photo are, for a blur by depth: read once and
 * kept, so where one presses is told at once and what is in focus is
 * painted as a hand changes it, while the blur itself is still being drawn.
 * A blur put on by hand is focused before it is there (doc's
 * `depthBlurFlow`), and the model it takes is asked for as every model is.
 */

const THING = 'blur-depth';

/** What was read last: of one photo at a time, by the job that asked. */
let last: {
  photoId: string;
  job: AnswerJob;
  answer: Promise<AreaAnswer>;
} | null = null;

/** Asks how far things are, or gives what was said to the same. */
function answerOf(photoId: string, job: AnswerJob): Promise<AreaAnswer> {
  if (last?.photoId === photoId && sameData(last.job.look, job.look)) {
    return last.answer;
  }
  const asked = { photoId, job, answer: areaAnswer(photoId, job) };
  last = asked;
  asked.answer.catch(() => {
    if (last === asked) last = null;
  });
  return asked.answer;
}

// What a photo that is closed said is of no more use.
usePhotoStore.subscribe(({ photos }) => {
  if (last && !photos[last.photoId]) last = null;
});

const portsOf = (photoId: string) => ({
  answer: (job: AnswerJob) => answerOf(photoId, job),
});

/** Makes a flow's edit; whether it was made. */
function commit<R>(photoId: string, flow: Flow<R>): R | null {
  const outcome = commitFlow(photoId, flow);
  if (outcome.done) return outcome.result;
  toldChanged(outcome);
  return null;
}

/**
 * Focuses a blur by depth where the hand says, or, with null, on what is
 * nearest toward the middle: at once where its depth is known already.
 */
export async function focusByHand(
  photoId: string,
  stepId: string,
  on: FocusOn,
): Promise<DepthFocus | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  return commit(
    photoId,
    await depthFocusFlow(photo, stepId, on, portsOf(photoId)),
  );
}

type Make = (now: PhotoDocument, others: string[]) => Edit<string> | null;

/**
 * Puts a blur by depth on the photo (`make`), focused: once its model is on
 * this device, in one way with the rest, and only then. Its step, or null.
 */
export const addFocused = (photoId: string, make: Make) =>
  findFlow(
    photoId,
    THING,
    (photo) => depthBlurFlow(photo, make, portsOf(photoId)),
    (flow) => commit(photoId, flow),
  );

/** Makes a blur of another way one by depth, focused, the same way. */
export const blurByDepth = (photoId: string, stepId: string) =>
  addFocused(photoId, byDepth(stepId));

export type BlurDepth = {
  state: 'reading' | 'there' | 'failed';
  /** From how near to how far what shows is. */
  span: DepthSpan;
  /** To paint it from; null until it is there. */
  kept: KeptAnswer | null;
};

const READING: BlurDepth = {
  state: 'reading',
  span: { near: 0, far: 100 },
  kept: null,
};

/** How far things are under a blur by depth, while `step` is one; read again as what is under it changes, once no hand is on it. */
export function useBlurDepth(photo: Photo, step: Step | null): BlurDepth {
  const [depth, setDepth] = useState(READING);
  const following = useTools((s) => s.following);
  const job = step && depthJob(photo, step.id);
  const asked = useRef<AnswerJob | null>(null);
  const [, askAgain] = useState(0);
  if (!job && depth !== READING) setDepth(READING);

  useEffect(() => {
    if (!job) {
      asked.current = null;
      return;
    }
    if (following) return;
    if (asked.current && sameData(asked.current.look, job.look)) return;
    asked.current = job;
    answerOf(photo.id, job).then(
      (answer) => {
        if (asked.current !== job || answer.kind !== 'depth') return;
        // The worker takes what it paints from: a copy, this one is kept.
        const map = { ...answer.map, data: answer.map.data.slice() };
        setDepth({
          state: 'there',
          span: spanOf(map),
          kept: renderEngine.selections.keepAnswer({ kind: 'depth', map }),
        });
      },
      (error: unknown) => {
        console.warn(error);
        if (asked.current !== job) return;
        setDepth({ ...READING, state: 'failed' });
      },
    );
  });
  useEffect(
    () =>
      renderEngine.selections.whenPaintLost(() => {
        asked.current = null;
        setDepth(READING);
        askAgain((n) => n + 1);
      }),
    [],
  );
  const { kept } = depth;
  useEffect(
    () => () => {
      if (kept) renderEngine.selections.letAnswerGo(kept);
    },
    [kept],
  );
  useEffect(
    () => () => {
      asked.current = null;
    },
    [],
  );
  return depth;
}
