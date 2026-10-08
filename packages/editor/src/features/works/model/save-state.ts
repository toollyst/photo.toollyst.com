import { create } from 'zustand';

/** How saving a photo's work is going. */
export type WorkSaving = 'saving' | 'saved' | 'error';

/** Each open photo's work, by photo id: being saved, saved, or failed. */
export const useWorkSaving = create<{ state: Record<string, WorkSaving> }>()(
  () => ({ state: {} }),
);

export function setWorkSaving(photoId: string, saving: WorkSaving) {
  const { state } = useWorkSaving.getState();
  if (state[photoId] === saving) return;
  useWorkSaving.setState({ state: { ...state, [photoId]: saving } });
}

export function clearWorkSaving(photoId: string) {
  const { state } = useWorkSaving.getState();
  if (!(photoId in state)) return;
  const { [photoId]: _, ...rest } = state;
  useWorkSaving.setState({ state: rest });
}
