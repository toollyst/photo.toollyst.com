'use client';

import { boxOn, flatAt, type Photo, usePhotoStore } from '@photo/editor';
import type { PressReading } from '@photo/engine';
import { useEffect, useRef, useState } from 'react';

import {
  inkOfPlace,
  limitOf,
  readPrint,
} from '../../../shared/model/stage/print';
import { useSpotPrint } from '../../../shared/model/stage/spot-print';

/** What the photo comes to on its paper, kept as it was until it is read again. */
export function usePrintReading(photo: Photo, limit: number | null) {
  const computing = usePhotoStore((s) => !!s.computing[photo.id]);
  const [reading, setReading] = useState<PressReading | null>(null);
  const most = limitOf(photo, limit);
  const proof = useSpotPrint((s) => s.made?.proof);
  const { id, steps, groups, layout } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what it is read of
  useEffect(() => {
    if (computing) return;
    let gone = false;
    void readPrint(photo, most).then((next) => {
      if (!gone && next) setReading(next);
    });
    return () => {
      gone = true;
    };
  }, [id, steps, groups, layout?.color, most, computing, proof]);
  return reading;
}

/** The ink under the mouse, or a finger, on the photo; null where there is none. */
export function useInkUnder(photo: Photo): number[] | null {
  const [ink, setInk] = useState<number[] | null>(null);
  // Its plates made, it is read of those.
  const proof = useSpotPrint((s) => s.made?.proof);
  /** Where it is, which outlives the photo's changes: read again of each. */
  const under = useRef<{ x: number; y: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: what it is read of
  useEffect(() => {
    let asked = under.current;
    let busy = false;
    let gone = false;
    // One at a time, and of those that wait only the last.
    const ask = async () => {
      if (busy) return;
      busy = true;
      while (asked && !gone) {
        const at = asked;
        asked = null;
        const next = await inkOfPlace(photo, at);
        if (!gone) setInk(next);
      }
      busy = false;
    };
    const onMove = (event: PointerEvent) => {
      const on = document.querySelector('[data-photo-shown]');
      const box = on && boxOn(on);
      if (!box?.width) return;
      const at = {
        x: (flatAt(event).x - box.left) / box.width,
        y: (flatAt(event).y - box.top) / box.height,
      };
      const over =
        at.x >= 0 &&
        at.x < 1 &&
        at.y >= 0 &&
        at.y < 1 &&
        event.target instanceof Element &&
        !!event.target.closest('[data-stage]');
      if (!over) {
        asked = under.current = null;
        setInk(null);
        return;
      }
      asked = under.current = at;
      void ask();
    };
    void ask();
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerdown', onMove, true);
    return () => {
      gone = true;
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerdown', onMove, true);
    };
  }, [photo, proof]);
  return ink;
}
