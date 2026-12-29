import { create } from 'zustand';

/** A color is being picked off the photo, for whoever asked; null: none is. */
export const useColorDrop = create<{
  asked: { photoId: string; onPick: (color: string) => void } | null;
}>(() => ({ asked: null }));

export const dropColor = (photoId: string, onPick: (color: string) => void) =>
  useColorDrop.setState({ asked: { photoId, onPick } });

export const endColorDrop = () => useColorDrop.setState({ asked: null });
