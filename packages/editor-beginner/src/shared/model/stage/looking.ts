import {
  BOARD_TOOL,
  type PhotoDocument,
  type Step,
  sameArea,
  sameSteps,
  selectedThing,
} from '@photo/doc';
import {
  type Photo,
  toolOf,
  useHeldTool,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import type { Area } from '@photo/engine';
import { create } from 'zustand';

import { useManyPicked } from '../../lib/use/use-many';

/**
 * What the column is about, one thing at a time: several picked together,
 * else what is selected of the picture, else the thing selected, else the
 * photo; between those, what the person turned to last.
 */
export type Target =
  | { kind: 'many'; count: number }
  /** A part of the picture (a rectangle drawn on it, a color). */
  | { kind: 'area'; area: Area }
  | { kind: 'step'; step: Step }
  | { kind: 'photo' }
  /** The photos open, this one with them. */
  | { kind: 'photos'; count: number };

type LookedAt = Exclude<Target['kind'], 'many'>;

/**
 * What each photo's person turned to last: drew or changed a selection,
 * selected a layer or pressed it again, pressed the photo, or asked for in
 * the title's list. None: the nearest there is.
 */
export const useLooking = create<Readonly<Record<string, LookedAt>>>(
  () => ({}),
);

const turnTo = (photoId: string, at: LookedAt | null) =>
  useLooking.setState((looking) => {
    if ((looking[photoId] ?? null) === at) return looking;
    const { [photoId]: _, ...rest } = looking;
    return at ? { ...rest, [photoId]: at } : rest;
  }, true);

const selectionOf = (photo: PhotoDocument | undefined) =>
  JSON.stringify(photo?.selection);

// Another thing selected is what it is about from then on, whoever did it:
// a part of the picture, or a layer. A selection that a crop only carried
// along is no news.
usePhotoStore.subscribe(({ photos }, before) => {
  if (photos === before.photos) return;
  for (const [id, now] of Object.entries(photos)) {
    const then = before.photos[id];
    if (!then || then === now) continue;
    if (now.area !== then.area && !sameArea(now, then)) {
      if (!now.area) {
        if (useLooking.getState()[id] === 'area') turnTo(id, null);
      } else if (!then.area || sameSteps(now, then)) {
        turnTo(id, 'area');
        continue;
      }
    }
    if (
      now.selection !== then.selection &&
      selectionOf(now) !== selectionOf(then)
    ) {
      turnedToSelected(id, now.selection.kind);
    }
  }
});

const turnedToSelected = (id: string, kind: Photo['selection']['kind']) =>
  turnTo(
    id,
    kind === 'step' || kind === 'group'
      ? 'step'
      : kind === 'source'
        ? 'photo'
        : null,
  );

// A press on what is selected already turns to it all the same; one on the
// photo, or off it, to the photo.
usePicked.subscribe(({ pressed, photoId, ids }, before) => {
  if (pressed && pressed !== before.pressed) {
    const { kind } = pressed.selection;
    turnTo(
      pressed.photoId,
      kind === 'step' || kind === 'group' ? 'step' : 'photo',
    );
  } else if (photoId && ids !== before.ids && ids.length > 1) {
    turnTo(photoId, null);
  }
});

const NONE: readonly string[] = [];

/** What the column is about, and what else it could be, the nearest first. */
export function useTarget(photo: Photo): {
  target: Target;
  others: Target[];
} {
  const many = useManyPicked(photo.id);
  const picked = usePicked((s) => (s.photoId === photo.id ? s.ids : NONE));
  const looking = useLooking((s) => s[photo.id]);
  const step = selectedThing(photo);
  // A tool that sets the photo's values (the dropper) shows them, whatever
  // is selected; it stays selected.
  const held = toolOf(useHeldTool(photo.id));
  const onPhoto = held?.kind === 'held' && held.on === 'photo' && !held.Options;
  const open = usePhotoStore((s) => s.tabs.length);
  const { area } = photo;
  const all: Target[] = [
    ...(onPhoto
      ? []
      : [
          ...(many ? [{ kind: 'many', count: picked.length } as const] : []),
          ...(area ? [{ kind: 'area', area } as const] : []),
          ...(step && !many ? [{ kind: 'step', step } as const] : []),
        ]),
    { kind: 'photo' },
    ...(open > 1 ? [{ kind: 'photos', count: open } as const] : []),
  ];
  const target =
    (!onPhoto && all.find(({ kind }) => kind === looking)) || all[0];
  return { target, others: all.filter((other) => other !== target) };
}

/** Looks at another of the targets; what is selected stays selected. */
export const lookAt = (photoId: string, target: Target | { kind: LookedAt }) =>
  turnTo(photoId, target.kind === 'many' ? null : target.kind);

/** Looks at the nearest there is again. */
export const lookAtNearest = (photoId: string) => turnTo(photoId, null);

/**
 * Whether what is selected of the picture is what the column is about, so
 * keys for a layer are not for the one selected with it.
 */
export function isAboutArea(photoId: string): boolean {
  const photo = usePhotoStore.getState().photos[photoId];
  const { photoId: on, ids } = usePicked.getState();
  if (!photo?.area) return false;
  const many = on === photoId && ids.length > 1;
  const looking = useLooking.getState()[photoId] ?? (many ? 'many' : 'area');
  return looking === 'area';
}

/** The name of the layer a board's own step stands for. */
export const boardName = (photo: Photo, step: Step): string | undefined =>
  step.toolId === BOARD_TOOL && step.groupId
    ? photo.groups[step.groupId]?.name
    : undefined;
