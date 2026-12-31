'use client';

import { layerFrame, type Photo, useT } from '@photo/editor';
import { useId } from 'react';

import { ValueLine } from '../px-slider';

/** The most a margin reaches, in % of the photo's shorter side. */
const MOST = 5;
/** How the slider goes: finer the less it is. */
const FINER = 2;

/**
 * How far past what is selected a fill reaches, in the photo's pixels; kept
 * as a share of its shorter side, so it is as far on another size.
 */
export function MarginLine({
  photo,
  name,
  value,
  onChange,
}: {
  photo: Photo;
  /** Another name than how far it reaches past what is selected. */
  name?: string;
  /** In % of the photo's shorter side. */
  value: number;
  onChange: (margin: number) => void;
}) {
  const t = useT();
  const id = useId();
  const { width, height } = layerFrame(photo);
  const pixel = 100 / Math.min(width, height);
  const most = Math.max(1, Math.round(MOST / pixel));
  return (
    <div data-margin>
      <ValueLine
        id={id}
        name={name ?? t('Reach past the edge')}
        value={Math.round(value / pixel)}
        unit="px"
        least={0}
        most={most}
        toSlider={(px) => (px / most) ** (1 / FINER)}
        fromSlider={(at) => Math.round(at ** FINER * most)}
        onChange={(px) => onChange(px * pixel)}
      />
    </div>
  );
}
