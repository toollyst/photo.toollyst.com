'use client';

import {
  colorView,
  type Photo,
  type StageLook,
  usePhotoStore,
} from '@photo/editor';
import type { ColorShow, Size } from '@photo/engine';
import { useEffect } from 'react';

import { limitOf, usePrint } from '../../../shared/model/stage/print';
import {
  endSpotPrint,
  hasSpots,
  makeSpotPrint,
  showSpotPrint,
  spotProofOf,
  useSpotPrint,
} from '../../../shared/model/stage/spot-print';

/**
 * The photo as it prints with inks of its own, in its place on the stage
 * while the print is seen: what a color alone can't tell the plate of.
 * Null: the photo, seen through the press's own.
 */
export function useSpotPrintLook(photo: Photo, size: Size): StageLook | null {
  const { on, show, plates, hidden, limit } = usePrint();
  const computing = usePhotoStore((s) => !!s.computing[photo.id]);
  const shown = useSpotPrint((s) => s.shown);
  const made = useSpotPrint((s) => s.made);
  const has = on && hasSpots(photo);
  const proof = has ? spotProofOf(photo, { made }) : null;
  useEffect(() => {
    if (!has) {
      endSpotPrint();
      return;
    }
    if (computing) return;
    const stop = new AbortController();
    void makeSpotPrint(photo, stop.signal);
    return () => stop.abort();
  }, [photo, has, computing]);
  useEffect(() => endSpotPrint, []);

  const color = photo.layout?.color;
  const most = limitOf(photo, limit);
  useEffect(() => {
    if (!proof) return;
    const stop = new AbortController();
    const inks = proof.spots.inks.flatMap(({ name, black }, i) => {
      if (show === 'change') return [];
      if (show !== 'plates') return [i];
      return (black ? plates.includes('k') : !hidden.includes(name)) ? [i] : [];
    });
    const alone = show === 'plates' && !plates.length && inks.length === 1;
    const colored = inks.some((i) => !proof.spots.inks[i].black);
    const view: ColorShow =
      show === 'plates'
        ? { plates: [...plates], ...(colored ? { inked: true } : {}) }
        : show === 'change'
          ? 'change'
          : 'colors';
    void colorView(color, view).then((asset) => {
      if (stop.signal.aborted) return;
      return showSpotPrint(
        proof,
        {
          view: asset,
          inks,
          ...(alone ? { alone } : {}),
          ...(show === 'over' ? { over: most } : {}),
        },
        stop.signal,
      );
    });
    return () => stop.abort();
  }, [proof, show, plates, hidden, color, most]);

  return proof && shown?.proof === proof.key
    ? {
        of: 'print',
        image: { ...size, picture: shown.picture },
        shown: true,
      }
    : null;
}
