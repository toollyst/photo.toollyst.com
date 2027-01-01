import {
  findOnScan,
  removeFromRecent,
  type ScanFound,
  splitScan,
  translate,
} from '@photo/editor';
import type { Placement } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { pickNone } from './library';

/*
 * Scans split into the photos that lie on them: what was found shows as
 * boxes over each scan, to be moved, taken off or added to, and the photos
 * are made of them together.
 */

/** A scan's picture to show, how large it is, and where its photos are. */
export type FoundScan = Omit<ScanFound, 'picture'> & { url: string };

/** A scan looked through; `failed` when it can't be read. */
export type ScanLook = { id: string; found: FoundScan | 'failed' };

type State = {
  /** The scans, in their order; null: none are. */
  ids: readonly string[] | null;
  looks: readonly ScanLook[];
  /** The one that shows. */
  at: number;
  /** The box whose handles show. */
  picked: number | null;
  /** How many scans are made into photos so far; null while none are. */
  made: number | null;
};

const NONE: State = { ids: null, looks: [], at: 0, picked: null, made: null };

export const useScans = create<State>()(() => NONE);
const { getState: now, setState: set } = useScans;

let stop: AbortController | null = null;

/** Looks for the photos on these scans, one after another. */
export async function askScans(ids: readonly string[]) {
  stop?.abort();
  const mine = new AbortController();
  stop = mine;
  clear();
  set({ ids });
  for (const id of ids) {
    const seen = await findOnScan(id, mine.signal).catch(() => null);
    if (mine.signal.aborted) return;
    const found = seen
      ? {
          url: URL.createObjectURL(seen.picture),
          size: seen.size,
          boxes: seen.boxes,
        }
      : 'failed';
    set({ looks: [...now().looks, { id, found }] });
  }
}

/** Ends it all: nothing asked for shows. */
function clear() {
  for (const { found } of now().looks) {
    if (found !== 'failed') URL.revokeObjectURL(found.url);
  }
  set(NONE);
}

export function endScans() {
  if (now().made !== null) return;
  stop?.abort();
  clear();
}

export const showScan = (at: number) => set({ at, picked: null });
export const pickBox = (picked: number | null) => set({ picked });

const change = (boxes: (now: readonly Placement[]) => Placement[]) =>
  set(({ looks, at }) => ({
    looks: looks.map((look, i) =>
      i === at && look.found !== 'failed'
        ? { ...look, found: { ...look.found, boxes: boxes(look.found.boxes) } }
        : look,
    ),
  }));

export const moveBox = (index: number, box: Placement) =>
  change((all) => all.map((each, i) => (i === index ? box : each)));

/** One more box, which takes the handles. */
export function addBox(box: Placement) {
  change((all) => [...all, box]);
  const found = now().looks[now().at]?.found;
  if (found && found !== 'failed') pickBox(found.boxes.length - 1);
}

export function removeBox(index: number) {
  change((all) => all.filter((_, i) => i !== index));
  pickBox(null);
}

export const boxesIn = (looks: readonly ScanLook[]) =>
  looks.reduce(
    (sum, { found }) => sum + (found === 'failed' ? 0 : found.boxes.length),
    0,
  );

/** Makes the photos, and says so with the way back. */
export async function makePhotos() {
  const { looks } = now();
  set({ made: 0, picked: null });
  const made: string[] = [];
  let failed = 0;
  // The last scan first: the newest come first in Recent.
  for (const { id, found } of [...looks].reverse()) {
    if (found !== 'failed' && found.boxes.length) {
      try {
        made.unshift(...(await splitScan(id, found.boxes)));
      } catch {
        failed++;
      }
    }
    set({ made: (now().made ?? 0) + 1 });
  }
  clear();
  pickNone();
  if (failed) {
    toast.add({
      type: 'error',
      title: translate('Couldn’t split every scan'),
      description: translate('Try again.'),
    });
  }
  if (!made.length) return;
  const notice = toast.add({
    type: 'success',
    title:
      made.length === 1
        ? translate('1 photo made of the scan')
        : translate('{count} photos made of the scan', { count: made.length }),
    description: translate(
      'They are in Recent, each on the scan’s own file. The scan stays.',
    ),
    actionProps: {
      children: translate('Undo'),
      onClick: () => {
        toast.close(notice);
        removeFromRecent(made);
      },
    },
  });
}
