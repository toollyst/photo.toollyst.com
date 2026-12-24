import { BOARD_TOOL, type PhotoDocument, type Step } from '@photo/doc';
import { type Photo, usePhotoStore, usePicked } from '@photo/editor';
import { create } from 'zustand';

import { barTarget } from '../lib/layer-bars';
import { useManyPicked } from '../lib/use-many';

/**
 * What the column is about, one thing at a time: several picked together,
 * else the thing selected, else the photo.
 */
export type Target =
  | { kind: 'many'; count: number }
  | { kind: 'step'; step: Step }
  | { kind: 'photo' };

/** What is selected and picked now, to tell when it is something else. */
const madeOf = (photo: PhotoDocument, picked: readonly string[]) =>
  JSON.stringify([photo.selection, picked]);

/** The photo looked at with something else selected, until that changes. */
const useLooking = create<{ photoId: string; of: string } | null>(() => null);

const NONE: readonly string[] = [];

/** What the column is about, and what else it could be, the nearest first. */
export function useTarget(photo: Photo): {
  target: Target;
  others: Target[];
} {
  const many = useManyPicked(photo.id);
  const picked = usePicked((s) => (s.photoId === photo.id ? s.ids : NONE));
  const looking = useLooking();
  const step = barTarget(photo);
  const selected: Target | null = many
    ? { kind: 'many', count: picked.length }
    : step
      ? { kind: 'step', step }
      : null;
  const whole: Target = { kind: 'photo' };
  if (!selected) return { target: whole, others: [] };
  return looking?.photoId === photo.id && looking.of === madeOf(photo, picked)
    ? { target: whole, others: [selected] }
    : { target: selected, others: [whole] };
}

/** Looks at another of the targets; what is selected stays selected. */
export function lookAt(photoId: string, target: Target) {
  const photo = usePhotoStore.getState().photos[photoId];
  const picked = usePicked.getState();
  useLooking.setState(
    photo && target.kind === 'photo'
      ? {
          photoId,
          of: madeOf(photo, picked.photoId === photoId ? picked.ids : NONE),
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
