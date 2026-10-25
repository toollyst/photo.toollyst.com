import type { Closing } from '@photo/platform';
import { create } from 'zustand';

import { usePhotoStore } from '../../../entities/photo';
import {
  flushWorks,
  forgetOpenPhotoRefs,
  worksWritten,
} from '../../../features/works';
import { hostAsksBeforeClosing } from '../../../shared/host';
import { windowClosing } from '../../../shared/platform';
import {
  closeRiskPhotos,
  closeRisks,
  homeLeaveRisk,
  type LeaveRisk,
} from './risks';

/**
 * The question the leave dialog asks now, if any: going Home from a photo,
 * or (`closing`) the app closing its window or quitting.
 */
export const useLeaveQuestion = create<{
  asking: {
    photoId: string | null;
    risk: LeaveRisk;
    closing?: Closing;
    /** Closing: how many other photos would lose something too. */
    others?: number;
  } | null;
}>()(() => ({ asking: null }));

let answer: ((leave: boolean) => void) | null = null;

/**
 * What the person let go already, by photo: the photo's `updatedAt` when
 * they chose to leave anyway. Asked again only after another edit.
 */
const letGo = new Map<string, number>();

/**
 * What going Home from the photo would lose, unless the person let it go
 * already as it is.
 */
export function homeRiskNow(photoId: string): LeaveRisk | null {
  const risk = homeLeaveRisk(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!risk || !photo) return null;
  return letGo.get(photoId) === photo.updatedAt ? null : risk;
}

/**
 * Asks before going Home from the photo when that would lose something
 * (the leave dialog); true at once when it wouldn't. True to leave.
 */
export function askToLeave(photoId: string): Promise<boolean> {
  const risk = homeRiskNow(photoId);
  if (!risk) return Promise.resolve(true);
  answer?.(false);
  useLeaveQuestion.setState({ asking: { photoId, risk } });
  return new Promise((resolve) => {
    answer = resolve;
  });
}

/** The person's answer: leave (and let it go as it is) or stay. */
export function answerLeave(leave: boolean) {
  const { asking } = useLeaveQuestion.getState();
  if (leave && asking?.photoId && !asking.closing) {
    const photo = usePhotoStore.getState().photos[asking.photoId];
    if (photo) letGo.set(asking.photoId, photo.updatedAt);
  }
  useLeaveQuestion.setState({ asking: null });
  const resolve = answer;
  answer = null;
  resolve?.(leave);
}

/**
 * Before the app closes its window or quits: writes what waits to be kept
 * and waits for it, then asks when closing would still lose something
 * (the leave dialog, saying why). True to let the window go; with works
 * off, the files its photos held are let go first (RT-176).
 */
async function askBeforeClosing(closing: Closing): Promise<boolean> {
  const close = await mayClose(closing);
  if (close) await forgetOpenPhotoRefs().catch(() => {});
  return close;
}

/** Whether the window may go: what waits written, and the person asked. */
async function mayClose(closing: Closing): Promise<boolean> {
  await worksWritten();
  const risks = closeRiskPhotos();
  const [first] = risks;
  if (!first) return true;
  const others = new Set(
    risks.flatMap(({ photoId }) =>
      photoId && photoId !== first.photoId ? [photoId] : [],
    ),
  ).size;
  answer?.(false);
  useLeaveQuestion.setState({ asking: { ...first, closing, others } });
  return new Promise((resolve) => {
    answer = resolve;
  });
}

/**
 * Asks before the window closes or reloads when that would lose something.
 * In a browser that is its own "Leave site?", which can't say why (the
 * in-app dialog does, going Home); an app that owns its window (desktop)
 * asks the editor first, which writes what waits and says why in the
 * dialog. Returns how to stop.
 */
export function startCloseGuard(): () => void {
  if (!hostAsksBeforeClosing()) {
    return windowClosing()?.answer(askBeforeClosing) ?? (() => {});
  }
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    // What waits to be kept is written now; it may finish while asked.
    flushWorks();
    if (!closeRisks().length) return;
    event.preventDefault();
    // Older browsers ask only when this is set.
    event.returnValue = '';
  };
  window.addEventListener('beforeunload', onBeforeUnload);
  return () => window.removeEventListener('beforeunload', onBeforeUnload);
}
