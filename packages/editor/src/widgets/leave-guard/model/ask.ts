import { create } from 'zustand';

import { usePhotoStore } from '../../../entities/photo';
import { flushWorks } from '../../../features/works';
import { hostAsksBeforeClosing } from '../../../shared/host';
import { closeRisks, homeLeaveRisk, type LeaveRisk } from './risks';

/** The question the leave dialog asks now, if any. */
export const useLeaveQuestion = create<{
  asking: { photoId: string; risk: LeaveRisk } | null;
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
  if (leave && asking) {
    const photo = usePhotoStore.getState().photos[asking.photoId];
    if (photo) letGo.set(asking.photoId, photo.updatedAt);
  }
  useLeaveQuestion.setState({ asking: null });
  const resolve = answer;
  answer = null;
  resolve?.(leave);
}

/**
 * Asks before the window closes or reloads when that would lose something:
 * the browser's own "Leave site?", which can't say why (the in-app dialog
 * does, going Home). Not where the host says closing doesn't ask (the
 * desktop app). Returns how to stop.
 */
export function startCloseGuard(): () => void {
  if (!hostAsksBeforeClosing()) return () => {};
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
