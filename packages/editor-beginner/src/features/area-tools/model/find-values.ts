import { lastPick } from '@photo/doc';
import {
  changePicked,
  findAgain,
  type Photo,
  type Thing,
  useFinding,
  usePhotoStore,
} from '@photo/editor';
import { settings } from '@photo/editor/platform';
import type { Area, AreaShape, PersonPart } from '@photo/engine';
import { create } from 'zustand';

import { useValuePress } from '../../../shared/model/value-press';

/*
 * How the tools that find take what they find. The values shown are those
 * of what was picked last, when the tool in hand picks its kind, and else
 * those set here; and what is shown is what the next press goes by, and
 * what is painted before it. Changing one changes what was picked last
 * too: nothing is picked again for it.
 */

export type FindValues = {
  /** A color picked on the photo: how far each channel may be from it (0–255). */
  color: { tolerance: number; contiguous: boolean };
  /** A ready color (Color Range), which measures how far otherwise (0–200); `low` and `high` are of a range of light. */
  range: { fuzziness: number; low: number; high: number };
  people: { parts: PersonPart[] };
  depth: { near: number; far: number; feather: number };
};

export type FindKind = keyof FindValues;

/** This visit's. As wide a depth as is taken round a press starts here too. */
export const FIND_START: FindValues = {
  color: { tolerance: 32, contiguous: true },
  range: { fuzziness: 40, low: 0, high: 100 },
  people: { parts: ['person'] },
  depth: { near: 0, far: 20, feather: 10 },
};

const useSet = create<FindValues>(() => FIND_START);

/** What of a shape is a value of its kind here. */
function valuesOf<Kind extends FindKind>(
  kind: Kind,
  shape: AreaShape | null,
): FindValues[Kind] | null {
  if (shape?.kind !== kind) return null;
  const all = shape as unknown as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(FIND_START[kind]).map((key) => [key, all[key]]),
  ) as FindValues[Kind];
}

/** What is looked for by each kind of values. */
const SOUGHT: Record<FindKind, Thing> = {
  color: 'color',
  range: 'color',
  people: 'people',
  depth: 'depth',
};

/** Whether something of a kind is being looked for on a photo: the values are what it goes by. */
const isSought = (
  photoId: string,
  kind: FindKind,
  { now }: ReturnType<typeof useFinding.getState>,
) => now?.photoId === photoId && now.thing === SOUGHT[kind];

const shownOf = <Kind extends FindKind>(
  kind: Kind,
  area: Area | null | undefined,
  set: FindValues,
  sought: boolean,
): FindValues[Kind] =>
  (sought ? null : valuesOf(kind, lastPick(area))) ?? set[kind];

/** The values the next press goes by. */
export const findValues = <Kind extends FindKind>(
  photoId: string,
  kind: Kind,
): FindValues[Kind] =>
  shownOf(
    kind,
    usePhotoStore.getState().photos[photoId]?.area,
    useSet.getState(),
    isSought(photoId, kind, useFinding.getState()),
  );

/**
 * The values something looked for from now on goes by: those shown, and as
 * they are changed until it is found.
 */
export function goBy<Kind extends FindKind>(
  photoId: string,
  kind: Kind,
): () => FindValues[Kind] {
  useSet.setState({
    [kind]: findValues(photoId, kind),
  } as Partial<FindValues>);
  return () => useSet.getState()[kind];
}

/** `findValues` while rendering. */
export function useFindValues<Kind extends FindKind>(
  photoId: string,
  kind: Kind,
): FindValues[Kind] {
  const area = usePhotoStore((s): Photo['area'] => s.photos[photoId]?.area);
  const sought = useFinding((s) => isSought(photoId, kind, s));
  return shownOf(kind, area, useSet(), sought);
}

/** What was selected last on a photo, while rendering, when it is of a kind. */
export function useLastPick<Kind extends AreaShape['kind']>(
  photoId: string,
  kind: Kind,
): Extract<AreaShape, { kind: Kind }> | null {
  const area = usePhotoStore((s): Photo['area'] => s.photos[photoId]?.area);
  const last = lastPick(area);
  return last?.kind === kind
    ? (last as Extract<AreaShape, { kind: Kind }>)
    : null;
}

/** Counts the drags of a value: each is one undo, however long it rests. */
let presses = 0;
useValuePress.subscribe(({ on }, before) => {
  if (on && !before.on) presses += 1;
});

/** Sets values for what is picked from now on, and of what is being looked for, or was picked last, when it is of their kind; false when there is neither. */
export function setFindValues<Kind extends FindKind>(
  photoId: string,
  kind: Kind,
  values: Partial<FindValues[Kind]>,
) {
  const next = { ...findValues(photoId, kind), ...values };
  useSet.setState({ [kind]: next } as Partial<FindValues>);
  if (isSought(photoId, kind, useFinding.getState())) {
    findAgain();
    return true;
  }
  if (lastPick(usePhotoStore.getState().photos[photoId]?.area)?.kind !== kind) {
    return false;
  }
  const { on } = useValuePress.getState();
  changePicked(photoId, values, on ? `values:${presses}` : undefined);
  return true;
}

/* ---------- painting before a press ---------- */

const KEY = 'toollyst:paint-ahead';

function kept(): boolean {
  try {
    return settings().get(KEY) !== 'off';
  } catch {
    // Storage refused: as it starts.
    return true;
  }
}

/** Whether what a press would select is painted before it, on this device. */
export const usePaintAhead = create<{ on: boolean }>(() => ({
  on: typeof window === 'undefined' ? true : kept(),
}));

export function setPaintAhead(on: boolean) {
  usePaintAhead.setState({ on });
  try {
    settings().set(KEY, on ? 'on' : 'off');
  } catch {
    // The device refuses to remember: it lasts until the page goes.
  }
}
