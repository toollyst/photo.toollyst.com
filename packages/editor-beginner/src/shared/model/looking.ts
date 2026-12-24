import {
  BOARD_TOOL,
  type PhotoDocument,
  type Step,
  selectedThing,
} from '@photo/doc';
import {
  type Photo,
  toolOf,
  useHeldTool,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import { create } from 'zustand';

import { useManyPicked } from '../lib/use-many';

/**
 * What the column is about, one thing at a time: several picked together,
 * else the thing selected, else the photo.
 */
export type Target =
  | { kind: 'many'; count: number }
  | { kind: 'step'; step: Step }
  | { kind: 'photo' }
  /** The photos open, this one with them. */
  | { kind: 'photos'; count: number };

/** What is selected and picked now, to tell when it is something else. */
const madeOf = (photo: PhotoDocument, picked: readonly string[]) =>
  JSON.stringify([photo.selection, picked]);

/** Looked at with something else selected, until that changes. */
export const useLooking = create<{
  photoId: string;
  of: string;
  at: 'photo' | 'photos';
} | null>(() => null);

const NONE: readonly string[] = [];

/** What the column is about, and what else it could be, the nearest first. */
export function useTarget(photo: Photo): {
  target: Target;
  others: Target[];
} {
  const many = useManyPicked(photo.id);
  const picked = usePicked((s) => (s.photoId === photo.id ? s.ids : NONE));
  const looking = useLooking();
  const step = selectedThing(photo);
  // A tool that sets the photo's values (the dropper) shows them, whatever
  // is selected; it stays selected.
  const held = toolOf(useHeldTool(photo.id));
  const onPhoto = held?.kind === 'held' && held.on === 'photo' && !held.Options;
  const selected: Target | null = onPhoto
    ? null
    : many
      ? { kind: 'many', count: picked.length }
      : step
        ? { kind: 'step', step }
        : null;
  const open = usePhotoStore((s) => s.tabs.length);
  const all: Target[] = [
    ...(selected ? [selected] : []),
    { kind: 'photo' },
    ...(open > 1 ? [{ kind: 'photos', count: open } as const] : []),
  ];
  const at =
    looking?.photoId === photo.id && looking.of === madeOf(photo, picked)
      ? looking.at
      : null;
  const target = (!onPhoto && all.find(({ kind }) => kind === at)) || all[0];
  return { target, others: all.filter((other) => other !== target) };
}

/** Looks at another of the targets; what is selected stays selected. */
export function lookAt(photoId: string, target: Target) {
  const photo = usePhotoStore.getState().photos[photoId];
  const picked = usePicked.getState();
  useLooking.setState(
    photo && (target.kind === 'photo' || target.kind === 'photos')
      ? {
          photoId,
          of: madeOf(photo, picked.photoId === photoId ? picked.ids : NONE),
          at: target.kind,
        }
      : null,
    true,
  );
}

/** The name of the layer a board's own step stands for. */
export const boardName = (photo: Photo, step: Step): string | undefined =>
  step.toolId === BOARD_TOOL && step.groupId
    ? photo.groups[step.groupId]?.name
    : undefined;
