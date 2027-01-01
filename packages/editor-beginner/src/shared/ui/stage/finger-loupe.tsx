'use client';

import { onScreen, useShownPicture } from '@photo/editor';
import type { Size } from '@photo/engine';
import { create } from 'zustand';
import type { Moved } from '../../lib/stage/drag-on-stage';
import { LineLoupe, type LoupeAt } from './loupe';

type Finger = {
  /** A finger was here: what it hides is asked for from then on. */
  used: boolean;
  /** Where it draws now, and the line it draws there. */
  now: { at: LoupeAt; d: string; frame: Size } | null;
};

/** What a finger draws with an area tool: a mouse hides nothing. */
const useFinger = create<Finger>(() => ({ used: false, now: null }));

/** Shows what is under the finger that draws, with the line it draws. */
export const showUnder = ({ at, client }: Moved, d: string, frame: Size) => {
  const seen = onScreen(client);
  useFinger.setState({
    used: true,
    now: {
      at: {
        x: at.x / frame.width,
        y: at.y / frame.height,
        left: seen.x,
        top: seen.y,
        finger: true,
      },
      d,
      frame,
    },
  });
};

/** The finger is gone, or draws no more. */
export const fingerGone = () => useFinger.setState({ now: null });

/** The photo's pixels under a finger that draws, large, over it. */
export function FingerLoupe({ photoId }: { photoId: string }) {
  const { used, now } = useFinger();
  const picture = useShownPicture(photoId, used);
  return now && picture ? (
    <LineLoupe
      picture={picture}
      at={now.at}
      line={{ d: now.d, frame: now.frame }}
    />
  ) : null;
}
