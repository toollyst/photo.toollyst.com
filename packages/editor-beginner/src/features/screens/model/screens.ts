import { msg, translate } from '@photo/editor';
import { create } from 'zustand';

import { say } from '../../../shared/lib/say';

/** How dark it is round the photo: as it is, dim, or nothing else to be seen. */
export type Lights = 'on' | 'dim' | 'off';

export const useScreens = create<{
  /** The photo and its bars over it, alone on the screen. */
  full: boolean;
  lights: Lights;
  /** The window the photo is in once more. */
  second: Window | null;
}>(() => ({ full: false, lights: 'on', second: null }));

/** The browser may refuse the whole screen: the photo is alone in the window all the same. */
export function goFull() {
  useScreens.setState({ full: true });
  document.documentElement.requestFullscreen?.().catch(() => {});
}

export function leaveFull(): boolean {
  if (!useScreens.getState().full) return false;
  useScreens.setState({ full: false });
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  return true;
}

export const toggleFull = () => leaveFull() || goFull();

const NEXT: Record<Lights, Lights> = { on: 'dim', dim: 'off', off: 'on' };

export const turnLights = () =>
  useScreens.setState(({ lights }) => ({ lights: NEXT[lights] }));

export function lightsOn(): boolean {
  if (useScreens.getState().lights === 'on') return false;
  useScreens.setState({ lights: 'on' });
  return true;
}

/** The window's name: a second press brings the same one, and the desktop app knows it by it. */
export const SECOND = 'toollyst-second-screen';

/** Opens it, or closes the one there is. */
export function toggleSecond() {
  const { second } = useScreens.getState();
  if (second && !second.closed) {
    second.close();
    useScreens.setState({ second: null });
    return;
  }
  const opened = window.open(
    'about:blank',
    SECOND,
    'popup,width=1100,height=760',
  );
  if (!opened) {
    say(
      translate('The photo in a second window'),
      msg('The browser didn’t let another window open. Allow pop-ups here.'),
    );
    return;
  }
  useScreens.setState({ second: opened });
}
