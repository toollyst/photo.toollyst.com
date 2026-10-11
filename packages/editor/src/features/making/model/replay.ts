import { create } from 'zustand';

import { projectMaking } from '../../../entities/photo';

/** How long each moment shows while the replay plays. */
export const MOMENT_MS = 2400;

type ReplayStore = {
  /** The sample being watched again; null while none is. */
  photoId: string | null;
  /** The moment shown, an index of the making's steps. */
  at: number;
  playing: boolean;
};

/** View state for this window only: never saved. */
export const useReplayStore = create<ReplayStore>(() => ({
  photoId: null,
  at: 0,
  playing: false,
}));

let timer: ReturnType<typeof setInterval> | undefined;

const stopTimer = () => {
  clearInterval(timer);
  timer = undefined;
};

const lastMoment = (photoId: string) =>
  (projectMaking(photoId)?.steps.length ?? 0) - 1;

/** Shows one moment of the making, stopping the play. */
export function showMoment(at: number) {
  const { photoId } = useReplayStore.getState();
  if (!photoId) return;
  stopTimer();
  const last = lastMoment(photoId);
  useReplayStore.setState({
    at: Math.max(0, Math.min(last, at)),
    playing: false,
  });
}

/** Plays the making from the moment shown, or from the start once at the end. */
export function playReplay() {
  const { photoId, at } = useReplayStore.getState();
  if (!photoId) return;
  const last = lastMoment(photoId);
  if (last < 0) return;
  stopTimer();
  useReplayStore.setState({ at: at >= last ? 0 : at, playing: true });
  timer = setInterval(() => {
    const next = useReplayStore.getState().at + 1;
    if (next >= last) {
      stopTimer();
      useReplayStore.setState({ at: last, playing: false });
    } else {
      useReplayStore.setState({ at: next });
    }
  }, MOMENT_MS);
}

export function pauseReplay() {
  stopTimer();
  useReplayStore.setState({ playing: false });
}

/**
 * Watches how a sample was made, from its first moment. False when the
 * photo keeps no making (it didn't open from a sample that has one).
 */
export function startReplay(photoId: string, { play = true } = {}) {
  if (lastMoment(photoId) < 0) return false;
  stopTimer();
  useReplayStore.setState({ photoId, at: 0, playing: false });
  if (play) playReplay();
  return true;
}

/** Leaves the replay: the photo shows as it is. */
export function stopReplay() {
  stopTimer();
  useReplayStore.setState({ photoId: null, at: 0, playing: false });
}
