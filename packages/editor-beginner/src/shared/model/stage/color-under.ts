import { layerFrame, usePhotoStore } from '@photo/editor';
import type { MeanColor } from '@photo/engine';
import { useEffect } from 'react';
import { create } from 'zustand';

import { placeOn } from '../../lib/stage/stage-places';
import { watchCount } from './counting';

/*
 * The color under the mouse, wherever it is on the photo and whatever tool
 * is in hand: read from a picture the render worker has, the newest place
 * next when the last is answered, so it never runs behind. A finger has
 * none: it covers what it is on.
 */

export type ColorUnder = {
  photoId: string;
  /** Where, 0–1 of the photo. */
  place: { x: number; y: number };
  color: MeanColor;
};

export const useColorUnder = create<{ now: ColorUnder | null }>(() => ({
  now: null,
}));

/** Reads it in the picture after `step` while something shows it (`on`). */
export function useReadUnder(
  photoId: string,
  step: string | null,
  on: boolean,
) {
  useEffect(() => {
    if (!on || !step) return;
    let place: ColorUnder['place'] | null = null;
    const watch = watchCount(photoId, step, null, ({ colors }) => {
      const color = colors?.[0];
      useColorUnder.setState({
        now: color && place ? { photoId, place, color } : null,
      });
    });
    const leave = () => {
      if (!place) return;
      place = null;
      watch.ask(null);
      useColorUnder.setState({ now: null });
    };
    const move = ({ target, clientX, clientY, pointerType }: PointerEvent) => {
      if (pointerType === 'touch') return;
      const stage = target instanceof Element && target.closest('[data-stage]');
      const next =
        stage &&
        placeOn(stage.querySelector('[data-stage-now]'), clientX, clientY);
      const photo = usePhotoStore.getState().photos[photoId];
      if (!next || !photo) return leave();
      place = next;
      watch.ask({
        name: `${next.x} ${next.y}`,
        bare: true,
        colors: { at: [next], size: 1, frame: layerFrame(photo).width },
      });
    };
    window.addEventListener('pointermove', move);
    document.documentElement.addEventListener('pointerleave', leave);
    return () => {
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', leave);
      leave();
      watch.stop();
    };
  }, [photoId, step, on]);
}
