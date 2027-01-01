import { create } from 'zustand';

/** The photo whose colors are being made a LUT of. */
export const useLutMaking = create<{ photoId: string | null }>(() => ({
  photoId: null,
}));

export const makeLut = (photoId: string) => useLutMaking.setState({ photoId });
export const closeLutMaking = () => useLutMaking.setState({ photoId: null });
