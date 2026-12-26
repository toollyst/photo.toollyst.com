import type { KeptAnswer, Paint, Size } from '@photo/engine';
import { create } from 'zustand';

/**
 * What a press would select, painted over the photo before it is pressed,
 * or how far things are: said by the tool in hand, drawn by the stage. This visit's, and no part
 * of the document.
 */
export type Painted = {
  photoId: string;
  /** What the picture said, kept: what it is painted from. */
  answer: KeptAnswer;
  what: Paint;
  /** The picture's, in its pixels. */
  size: Size;
  /** Which it is, where that is known without reading all `what` says. */
  name?: string;
  /** Called as it shows, or one before it that goes on in it. */
  shown?: () => void;
};

export const usePainted = create<{ now: Painted | null }>(() => ({
  now: null,
}));

export const paint = (now: Painted | null) => {
  if (usePainted.getState().now !== now) usePainted.setState({ now });
};
