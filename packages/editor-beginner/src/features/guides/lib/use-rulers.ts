import { setRulerZero } from '@photo/doc';
import {
  type Photo,
  readStageAids,
  type StageRulers,
  usePhotoStore,
  useStageAids,
} from '@photo/editor';
import type { Rect } from '@photo/engine';
import { useEffect } from 'react';

import { pressRulers, useGuideInHand } from '../model/hand';

/** The rulers round a photo, when they are shown: in its unit, from its zero, its guides marked on them. */
export function useRulers(
  photo: Photo,
  /** What is selected, in 0–1 units of the picture. */
  highlight: Rect | null | undefined,
  top: number,
): StageRulers | null {
  useEffect(readStageAids, []);
  const { rulers, guides } = useStageAids();
  const hand = useGuideInHand(photo.id);
  if (!rulers) return null;
  const { layout } = photo;
  return {
    unit: layout?.units,
    ppi: layout?.ppi,
    zero: layout?.zero,
    highlight,
    top,
    marks: guides
      ? layout?.guides?.map((guide) =>
          // In a hand its mark goes with it.
          hand?.moving && hand.id === guide.id && hand.axis !== 'both'
            ? { ...guide, at: hand.at[hand.axis] }
            : guide,
        )
      : [],
    picked: hand?.id,
    onPress: (on, event) => pressRulers(photo, on, event),
    onReset: () =>
      usePhotoStore.getState().edit(photo.id, (now) => setRulerZero(now, null)),
  };
}
