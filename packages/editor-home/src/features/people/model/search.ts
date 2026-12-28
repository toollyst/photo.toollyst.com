import { findPeopleInPhotos } from '@photo/editor';
import { create } from 'zustand';

type FaceSearch = {
  /** How far it is; null while no one looks. */
  going: { done: number; total: number } | null;
  /** Photos that couldn't be read the last time. */
  failed: number;
  /** It ended on something that wasn't a photo's fault. */
  broke: boolean;
};

/** Looking for faces, wherever the person goes meanwhile. */
export const useFaceSearch = create<FaceSearch>()(() => ({
  going: null,
  failed: 0,
  broke: false,
}));

let stop: AbortController | null = null;

export const stopFaceSearch = () => stop?.abort();

/** Looks for faces in every photo not looked through yet, the newest first. */
export async function searchFaces() {
  if (stop) return;
  stop = new AbortController();
  const { signal } = stop;
  useFaceSearch.setState({
    going: { done: 0, total: 0 },
    failed: 0,
    broke: false,
  });
  try {
    let told = 0;
    const { failed } = await findPeopleInPhotos({
      signal,
      onLooked: (done, total) => {
        const now = performance.now();
        if (now - told < 100 && done < total) return;
        told = now;
        useFaceSearch.setState({ going: { done, total } });
      },
    });
    useFaceSearch.setState({ failed: failed.length });
  } catch {
    useFaceSearch.setState({ broke: true });
  } finally {
    stop = null;
    useFaceSearch.setState({ going: null });
  }
}
