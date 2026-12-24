import { useEffect, useSyncExternalStore } from 'react';
import { create } from 'zustand';

import { isHdrPhoto, showsLight, usePhotoStore } from '../../../entities/photo';
import { settings } from '../../../shared/platform';

/*
 * Whether the stage shows an HDR photo's light past white. A screen that
 * can (the browser says; it follows the window from one to another) shows
 * it, unless the person looks at the SDR picture instead (HDR off, by the
 * zoom): how the photo is on every other screen. A way of looking kept on
 * the device, never a change to the photo.
 */

const SETTING = 'toollyst:hdr-view';
const OFF = 'off';

/** The person's choice; on until they say otherwise. */
const useHdrView = create<{ on: boolean; read: boolean }>(() => ({
  on: true,
  read: false,
}));

/** The choice kept on the device, once there is a page to read it on. */
function readChoice() {
  if (useHdrView.getState().read) return;
  let on = true;
  try {
    on = settings().get(SETTING) !== OFF;
  } catch {
    // The device keeps nothing here: on.
  }
  useHdrView.setState({ on, read: true });
}

export function setHdrView(on: boolean) {
  useHdrView.setState({ on, read: true });
  try {
    if (on) settings().remove(SETTING);
    else settings().set(SETTING, OFF);
  } catch {
    // Kept for this window only.
  }
}

const HIGH = '(dynamic-range: high)';

const listen = (changed: () => void) => {
  const query = window.matchMedia(HIGH);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};

/** Whether the screen the window is on shows light brighter than white. */
const useHdrScreen = () =>
  useSyncExternalStore(
    listen,
    () => window.matchMedia(HIGH).matches,
    () => false,
  );

/** Whether the stage shows this photo with its light past white. */
export function useShowsPastWhite(photoId: string | undefined): boolean {
  const can = useHdrScreen();
  const on = useHdrView((s) => s.on);
  const hdr = usePhotoStore((s) => {
    const photo = photoId ? s.photos[photoId] : undefined;
    return !!photo && isHdrPhoto(photo);
  });
  useEffect(readChoice, []);
  return can && on && hdr;
}

/**
 * The HDR toggle of a photo: its choice, or null where it would do nothing
 * (a screen that can't, an ordinary photo, no light past white left in it).
 */
export function useHdrToggle(photoId: string): boolean | null {
  const can = useHdrScreen();
  const on = useHdrView((s) => s.on);
  const light = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return !!photo && showsLight(photo, s.results[photoId]);
  });
  return can && light ? on : null;
}
