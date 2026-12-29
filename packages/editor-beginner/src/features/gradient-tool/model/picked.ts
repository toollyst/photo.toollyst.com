import { create } from 'zustand';

/** The points of a freeform gradient or a mesh picked, of which layer; no edit, and never saved. */
const usePicks = create<{ stepId: string | null; points: readonly number[] }>(
  () => ({ stepId: null, points: [] }),
);

const NONE: readonly number[] = [];

/** Those picked that are still there. */
export function usePickedPoints(
  stepId: string | undefined,
  count: number,
): readonly number[] {
  const picked = usePicks();
  if (!stepId || picked.stepId !== stepId) return NONE;
  return picked.points.every((index) => index < count)
    ? picked.points
    : picked.points.filter((index) => index < count);
}

export const pickPoints = (stepId: string, points: readonly number[]) =>
  usePicks.setState({ stepId, points });

export const pickedNow = (stepId: string): readonly number[] => {
  const picked = usePicks.getState();
  return picked.stepId === stepId ? picked.points : NONE;
};

/** Lets go of them; false when none was. */
export function letPointsGo(): boolean {
  if (!usePicks.getState().points.length) return false;
  usePicks.setState({ stepId: null, points: NONE });
  return true;
}
