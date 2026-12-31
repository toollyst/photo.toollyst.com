'use client';

import { layerFrame, usePhotoStore, useT } from '@photo/editor';
import { useId } from 'react';

import { LINE_WIDTH, setPathLook, usePathLook } from '../model/tools/path-look';
import { BarChip } from './glass';
import { ValueLine } from './px-slider';

/** A line, or a shape filled with the color once it is closed. */
export function LookChips() {
  const t = useT();
  const look = usePathLook((s) => s.look);
  return (
    <>
      <BarChip
        pressed={look === 'line'}
        onClick={() => setPathLook({ look: 'line' })}
        className="shrink-0"
      >
        {t('Line')}
      </BarChip>
      <BarChip
        pressed={look === 'fill'}
        onClick={() => setPathLook({ look: 'fill' })}
        className="shrink-0"
      >
        {t('Filled')}
      </BarChip>
    </>
  );
}

/** How thick a line is, in pixels of the photo; the narrow ones have as much of the slider as the wide. */
export function LineWidth({
  photoId,
  off,
}: {
  photoId: string;
  /** There is no line; left out: as the look says. */
  off?: boolean;
}) {
  const t = useT();
  const id = useId();
  const short = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    const { width, height } = photo
      ? layerFrame(photo)
      : { width: 1, height: 1 };
    return Math.min(width, height);
  });
  const { width, look } = usePathLook();
  const most = Math.max(2, Math.round((short * LINE_WIDTH.max) / 100));
  const span = Math.log(most);
  return (
    <ValueLine
      id={id}
      name={t('Stroke width')}
      value={Math.max(1, Math.round((short * width) / 100))}
      unit="px"
      least={1}
      most={most}
      disabled={off ?? look === 'fill'}
      toSlider={(px) => Math.log(px) / span}
      fromSlider={(at) => Math.round(Math.exp(at * span))}
      onChange={(px) =>
        setPathLook({
          width: Math.max(LINE_WIDTH.min, (100 * px) / short),
        })
      }
    />
  );
}
