import { toast } from '@photo/ui/components/toast';

import { usePhotoStore } from '../../../entities/photo';
import { readWorkRecordOf } from '../../../entities/work';
import { openWork } from '../../../features/open-photo';
import {
  type Locale,
  localePath,
  splitLocalePath,
  translate,
} from '../../../shared/i18n';
import {
  OPENING_ATTRIBUTE,
  photoPath,
  readPhotoPath,
} from '../../../shared/lib/studio-path';
import { askToLeave, homeRiskNow } from '../../../widgets/leave-guard';

/*
 * The studio's address follows what it shows, and Back and Forward move
 * through it (shared/lib/studio-path.ts): Home is the page's own address,
 * a photo `/works/<id>`.
 * Opening a photo from Home pushes its address, so Back goes Home; a photo
 * opened elsewhere (a file, a paste, a new canvas, an agent) pushes its
 * own, and one gone to from the open photos (`switchPhoto`) takes the place
 * of the one before, so Back is still Home. Loading an address opens what it names, or Home with a word
 * when there is no such thing. The history is the browser's own
 * (pushState), never the router's: the studio and its photos stay as they
 * are, in the desktop app too.
 */

/** What the studio keeps in a history entry it made. */
type Entry = {
  /** Pushed from Home: Back from it is going Home. */
  fromHome?: boolean;
  /**
   * The page that pushed it. Back from an entry another page pushed (before
   * a reload) loads that page again: the studio goes Home in place instead.
   */
  page?: string;
};

/** This page, as entries name it. */
const page = Math.random().toString(36).slice(2);

const entryOf = (state: unknown): Entry =>
  (state as { studio?: Entry } | null)?.studio ?? {};

/** The page's language, from its address. */
let locale: Locale = 'en';
/** Home's address: the page the studio is on (`/`, `/ko`). */
let homeHref = '/';
/** An address is opening: the store doesn't show it yet, and that's fine. */
let opening = false;
/** Going from one open photo to another: the address changes, Back does not. */
let switching = false;
/** Going back on purpose, already asked: the next Back leaves at once. */
let leaving = false;

const here = () => window.location.pathname;
const hereHref = () => window.location.pathname + window.location.search;

/** The address of what the studio shows: null on Home (the page's own). */
function shownPath(): string | null {
  const { activeId } = usePhotoStore.getState();
  return activeId ? photoPath(locale, activeId) : null;
}

// Only `studio` is ours: the router adds its own to what it is given.
const push = (path: string, entry: Entry) =>
  window.history.pushState({ studio: { ...entry, page } }, '', path);
const replace = (path: string, entry: Entry) =>
  window.history.replaceState({ studio: entry }, '', path);

/** Makes the address say what the studio shows, after any change. */
function follow() {
  if (opening) return;
  const want = shownPath();
  const at = readPhotoPath(here());
  if (want === null) {
    // Home, or a photo closed: Home's address.
    if (at) push(homeHref, {});
    return;
  }
  if (want !== here()) {
    if (!at) {
      homeHref = hereHref();
      push(want, { fromHome: true });
    } else if (switching) {
      replace(want, entryOf(window.history.state));
    } else {
      push(want, {});
    }
  }
}

/** Goes to another of the open photos. */
export function switchPhoto(photoId: string) {
  switching = true;
  try {
    usePhotoStore.getState().openPhoto(photoId);
  } finally {
    switching = false;
  }
}

/**
 * Closes one of the open photos, asked first when that would lose
 * something: it leaves the open ones only, so photos that use it still
 * have it, and its work is in Recent. The next one shows in its place (the
 * one before when it was the last).
 */
export async function closePhoto(photoId: string) {
  if (!(await askToLeave(photoId))) return;
  const { activeId, tabs, closeTab } = usePhotoStore.getState();
  const at = tabs.indexOf(photoId);
  const next = tabs[at + 1] ?? tabs[at - 1];
  if (activeId === photoId && next) switchPhoto(next);
  closeTab(photoId);
}

/** Opens what an address names. False when it can't: said in a toast. */
async function openAddress(id: string): Promise<boolean> {
  if (usePhotoStore.getState().photos[id]) {
    usePhotoStore.getState().openPhoto(id);
    return true;
  }
  if (!(await readWorkRecordOf(id).catch(() => null))) {
    toast.add({
      type: 'info',
      title: translate('This photo isn’t in Recent'),
      description: translate(
        'It was removed, or edited in another browser or app.',
      ),
    });
    return false;
  }
  // Says itself why it can't, or asks to pick the photo again.
  return 'opened' in (await openWork(id));
}

/** Shows what the address names, or Home where it names nothing open. */
async function showAddress(id: string) {
  opening = true;
  let opened = false;
  try {
    opened = await openAddress(id);
  } finally {
    opening = false;
  }
  if (!opened) {
    replace(homeHref, {});
    usePhotoStore.getState().showStart();
  }
  follow();
}

/** Back or Forward. */
async function onPopState() {
  const address = readPhotoPath(here());
  const wasLeaving = leaving;
  leaving = false;
  if (address) {
    await showAddress(address.id);
    return;
  }
  homeHref = hereHref();
  const { activeId } = usePhotoStore.getState();
  if (!activeId) return;
  if (wasLeaving || !homeRiskNow(activeId)) {
    usePhotoStore.getState().showStart();
    return;
  }
  // Back can't be held: the photo's address again, while the person says.
  const path = shownPath();
  if (path) push(path, { fromHome: true });
  if (await askToLeave(activeId)) {
    leaving = true;
    window.history.back();
  }
}

/**
 * Leaves the photo for Home (the editor's way back): asks first when that
 * would lose something, then goes Back when the photo was opened from
 * Home, so Forward opens it again.
 */
export async function goHome() {
  const { activeId } = usePhotoStore.getState();
  if (!activeId) return;
  if (!(await askToLeave(activeId))) return;
  const entry = entryOf(window.history.state);
  if (readPhotoPath(here()) && entry.fromHome && entry.page === page) {
    leaving = true;
    window.history.back();
    return;
  }
  usePhotoStore.getState().showStart();
}

/**
 * Starts the studio's addresses: opens the photo the page's address names
 * (Home stays hidden meanwhile: the boot script), then keeps the address
 * in step with what shows, and Back and Forward with it. Returns how to
 * stop.
 */
export function startStudioPaths(): () => void {
  const address = readPhotoPath(here());
  locale = address?.locale ?? splitLocalePath(here()).locale;
  homeHref = address ? localePath(locale, '/') : hereHref();
  const stop = usePhotoStore.subscribe((state, prev) => {
    if (
      state.activeId !== prev.activeId ||
      (state.activeId &&
        state.photos[state.activeId]?.updatedAt !==
          prev.photos[state.activeId]?.updatedAt)
    ) {
      follow();
    }
  });
  const onPop = () => void onPopState();
  window.addEventListener('popstate', onPop);
  const ready = () =>
    document.documentElement.removeAttribute(OPENING_ATTRIBUTE);
  if (address) void showAddress(address.id).finally(ready);
  else {
    ready();
    follow();
  }
  return () => {
    stop();
    window.removeEventListener('popstate', onPop);
  };
}
