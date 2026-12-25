'use client';

import type { Photo } from '@photo/editor';
import { useId } from 'react';

import { ValueLine } from '../../../shared/ui/px-slider';
import {
  edgePixels,
  fromPlace,
  holdEdge,
  type Length,
  reachOf,
  setEdgePixels,
  toPlace,
} from '../model/edge-values';

/** One length of a selection's edge in a line, in the photo's pixels; faint while nothing is selected. */
export function EdgeLength({
  photo,
  of,
  name,
  frame,
}: {
  photo: Photo;
  of: Length;
  /** Its name, translated. */
  name: string;
  frame: { width: number; height: number };
}) {
  const id = useId();
  const { most, slider } = reachOf(of, frame);
  const both = of === 'move';
  return (
    <div data-edge={of}>
      <ValueLine
        id={id}
        name={name}
        value={edgePixels(photo)[of]}
        unit="px"
        least={both ? -most : 0}
        most={most}
        both={both}
        toSlider={(value) => toPlace(value, slider)}
        fromSlider={(at) => fromPlace(at, slider)}
        disabled={!photo.area}
        onPress={holdEdge(photo.id)}
        onChange={(value) => setEdgePixels(photo.id, of, value)}
      />
    </div>
  );
}
