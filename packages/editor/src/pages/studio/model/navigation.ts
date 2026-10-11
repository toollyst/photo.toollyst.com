import { toast } from '@photo/ui/components/toast';

import {
  photoOrigin,
  untouchedSample,
  usePhotoStore,
} from '../../../entities/photo';
import { readWorkRecordOf } from '../../../entities/work';
import { openWork } from '../../../features/open-photo';
import { openSampleById } from '../../../features/samples';
import {
  type Locale,
  localePath,
  splitLocalePath,
  translate,
} from '../../../shared/i18n';
import {
  OPENING_ATTRIBUTE,
  type PhotoAddress,
  photoPath,
  readHomePath,
  readPhotoPath,
  shelfPath,
} from '../../../shared/lib/studio-path';
import { askToLeave, homeRiskNow } from '../../../widgets/leave-guard';
import { useHomeShelf } from './shelf';

/*
 * The studio's address follows what it shows, and Back and Forward move
 * through it (shared/lib/studio-path.ts): Home is the page's own address,
 * and on the studio's own Home its shelf too (`/recent`, `/samples`, pushed
 * as the person picks one), an untouched sample is `/samples/<id>`, any
 * other photo `/works/<id>`.
 * Opening a photo from Home pushes its address, so Back goes Home; a sample
 * edited becomes its work in place (replaced, as Recent now keeps it); a
 * photo opened elsewhere (a file, a paste, a new canvas, an agent) pushes
 * its own. Loading an address opens what it names, or Home with a word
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
/** Home's address: the page the studio is on (`/`, a tool's page). */
let homeHref = '/';
/** The photo the address last said, by photo id. */
let shown: string | null = null;
/** An address is opening: the store doesn't show it yet, and that's fine. */
let opening = false;
/** Going back on purpose, already asked: the next Back leaves at once. */
let leaving = false;

const here = () => window.location.pathname;
const hereHref = () => window.location.pathname + window.location.search;

/** The address of what the studio shows: null on Home (the page's own). */
function shownPath(): string | null {
  const { activeId } = usePhotoStore.getState();
  if (!activeId) return null;
  const sample = untouchedSample(activeId);
  return photoPath(
    locale,
    sample ? { kind: 'sample', id: sample } : { kind: 'work', id: activeId },
  );
}

// Only `studio` is ours: the router adds its own to what it is given.
const push = (path: string, entry: Entry) =>
  window.history.pushState({ studio: { ...entry, page } }, '', path);
const replace = (path: string, entry: Entry) =>
  window.history.replaceState({ studio: entry }, '', path);

/** The shelf the studio's own Home address says, shown; other pages keep theirs. */
function shelfFromAddress() {
  const home = readHomePath(here());
  if (home) useHomeShelf.setState({ shelf: home.shelf ?? 'recent' });
}

/** A shelf picked on the studio's own Home: its address, pushed. */
function followShelf() {
  if (usePhotoStore.getState().activeId) return;
  const home = readHomePath(here());
  const { shelf } = useHomeShelf.getState();
  if (!home || (home.shelf ?? 'recent') === shelf) return;
  homeHref = shelfPath(locale, shelf);
  push(homeHref, {});
}

/** Makes the address say what the studio shows, after any change. */
function follow() {
  if (opening) return;
  const want = shownPath();
  const { activeId } = usePhotoStore.getState();
  const at = readPhotoPath(here());
  if (want === null) {
    shown = null;
    // Home, or a photo closed: Home's address.
    if (at) push(homeHref, {});
    return;
  }
  if (want !== here()) {
    if (!at) {
      homeHref = hereHref();
      push(want, { fromHome: true });
    } else if (shown === activeId) {
      // The same photo, now kept as a work (a sample edited).
      replace(want, entryOf(window.history.state));
    } else {
      push(want, {});
    }
  }
  shown = activeId;
}

/** The open photo an address names, if it is open in this window. */
function openPhotoOf(address: PhotoAddress): string | null {
  const { photos } = usePhotoStore.getState();
  if (address.kind === 'work') return photos[address.id] ? address.id : null;
  return (
    Object.keys(photos).find((id) => {
      const origin = photoOrigin(id);
      return origin?.kind === 'sample' && origin.id === address.id;
    }) ?? null
  );
}

/** Opens what an address names. False when it can't: said in a toast. */
async function openAddress(address: PhotoAddress): Promise<boolean> {
  const open = openPhotoOf(address);
  if (open) {
    usePhotoStore.getState().openPhoto(open);
    return true;
  }
  if (address.kind === 'sample') {
    const opened = await openSampleById(address.id).catch(() => null);
    if (opened) return true;
    toast.add({
      type: 'info',
      title: translate('This sample isn’t here'),
      description: translate('Open another from Samples.'),
    });
    return false;
  }
  if (!(await readWorkRecordOf(address.id).catch(() => null))) {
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
  return 'opened' in (await openWork(address.id));
}

/** Shows what the address names, or Home where it names nothing open. */
async function showAddress(address: PhotoAddress) {
  opening = true;
  let opened = false;
  try {
    opened = await openAddress(address);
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
    await showAddress(address);
    return;
  }
  homeHref = hereHref();
  shelfFromAddress();
  const { activeId } = usePhotoStore.getState();
  if (!activeId) return;
  if (wasLeaving || !homeRiskNow(activeId)) {
    usePhotoStore.getState().showStart();
    shown = null;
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
  // Home after a sample's address is Samples; after a work's, Recent.
  homeHref = address
    ? address.kind === 'sample'
      ? shelfPath(locale, 'samples')
      : localePath(locale, '/')
    : hereHref();
  if (address?.kind === 'sample') useHomeShelf.setState({ shelf: 'samples' });
  else shelfFromAddress();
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
  const stopShelf = useHomeShelf.subscribe(followShelf);
  const onPop = () => void onPopState();
  window.addEventListener('popstate', onPop);
  const ready = () =>
    document.documentElement.removeAttribute(OPENING_ATTRIBUTE);
  if (address) void showAddress(address).finally(ready);
  else {
    ready();
    follow();
  }
  return () => {
    stop();
    stopShelf();
    window.removeEventListener('popstate', onPop);
  };
}
