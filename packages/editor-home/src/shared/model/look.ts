import type { CullReason } from '@photo/doc';
import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

import { type LookSet, lookAt } from '../lib/look-set';

/*
 * Looking at Home's photos large, to pick and compare them: what is looked
 * at, how closely, and how the person likes it (kept on the device). Home's
 * photos start it; the look itself is a widget over them.
 */

/** Screen pixels for each of the photo's, and what of it is in the middle. */
export type LookZoom = { scale: number; x: number; y: number };

type LookState = {
  /** Null: Home's photos show. */
  set: LookSet | null;
  /** Null: whole. The same for every photo, gone through or side by side. */
  zoom: LookZoom | null;
  /** How far each lies off the others, moved by hand. */
  off: Readonly<Record<string, { x: number; y: number }>>;
  /** One asked where it was focused, whose file doesn't say: it says so for a moment. */
  unsaid: string | null;
  /** Why each was found, when these are those a search set aside. */
  found: Readonly<Record<string, readonly CullReason[]>> | null;
};

const NONE: LookState = {
  set: null,
  zoom: null,
  off: {},
  unsaid: null,
  found: null,
};

export const useLook = create<LookState>()(() => NONE);

/** How the person likes to look. */
export type LookLikes = {
  /** Their faces beside them. */
  faces: boolean;
  /** What is said of them beside them, in the faces' place. */
  info: boolean;
  /** How much round a face is shown, of the photo's shorter side: the same for every face, never made to fit one. */
  faceSpan: number;
  /** Where the camera focused, marked on them. */
  focus: boolean;
  /** On to the next photo once one is marked. */
  goOn: boolean;
};

const SETTING = 'toollyst:look';
/** The least and the most round a face. */
export const FACE_SPANS = { least: 0.06, most: 1 };

export const useLookLikes = create<LookLikes>()(() => ({
  faces: false,
  info: false,
  faceSpan: 0.4,
  focus: false,
  goOn: false,
}));

/** What was kept of it; called once the page is there. */
export function loadLookLikes() {
  try {
    const kept = JSON.parse(settings().get(SETTING) ?? 'null');
    if (!kept) return;
    useLookLikes.setState({
      faces: kept.faces === true,
      info: kept.info === true && kept.faces !== true,
      goOn: kept.goOn === true,
      focus: kept.focus === true,
      ...(kept.faceSpan >= FACE_SPANS.least && kept.faceSpan <= FACE_SPANS.most
        ? { faceSpan: Number(kept.faceSpan) }
        : {}),
    });
  } catch {
    // Not kept, or not ours: as it comes.
  }
}

export function likeLook(change: Partial<LookLikes>) {
  useLookLikes.setState(change);
  try {
    settings().set(SETTING, JSON.stringify(useLookLikes.getState()));
  } catch {
    // The device refuses to remember: it lasts until the window goes.
  }
}

/** Puts one thing beside the photos, in place of what was there; the same again puts it away. */
export const toggleBeside = (what: 'faces' | 'info') => {
  const isOn = useLookLikes.getState()[what];
  likeLook({ faces: false, info: false, [what]: !isOn });
};

/**
 * Looks at photos: those picked side by side (many: one after another), or
 * the one gone to among all that show (`ids`, in their order).
 */
export function startLook(
  ids: readonly string[],
  picked: readonly string[],
  at: string | null,
  found: LookState['found'] = null,
) {
  const set = lookAt(ids, picked, at);
  if (set) useLook.setState({ ...NONE, set, found });
}

export const endLook = () => useLook.setState(NONE);

/** Changes what is looked at. */
export function changeLook(change: (set: LookSet) => LookSet | null) {
  const { set } = useLook.getState();
  if (!set) return;
  const next = change(set);
  if (next) useLook.setState({ set: next });
  else endLook();
}

/** The photos the person is asked what to look for in; null: no one is asked. */
export const useSearchAsk = create<{ ids: readonly string[] | null }>()(() => ({
  ids: null,
}));

/** Asks what may be set aside of these photos. */
export const askSearch = (ids: readonly string[] | null) =>
  useSearchAsk.setState({ ids });
