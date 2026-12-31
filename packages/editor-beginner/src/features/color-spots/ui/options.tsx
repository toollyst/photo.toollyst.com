'use client';

import { ColorButton, useT } from '@photo/editor';
import { Trash2Icon } from 'lucide-react';
import { useId } from 'react';

import { usePickedPoints } from '../../../shared/model/tools/picked-points';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';
import { changeSpots, removeSpots, useSpots } from '../model/spots';

/** The first of the colors picked, and which it is. */
function usePickedSpot(photoId: string) {
  const spots = useSpots(photoId);
  const [first, ...more] = usePickedPoints(
    spots?.stepId,
    spots?.points.length ?? 0,
  );
  const point = spots?.points[first];
  return spots && point ? { spots, first, more, point } : null;
}

function SpotColor({ photoId }: { photoId: string }) {
  const t = useT();
  const picked = usePickedSpot(photoId);
  if (!picked) return null;
  const { spots, first, more, point } = picked;
  return (
    <ColorButton
      label={t('Color {number}', { number: first + 1 })}
      value={point.color}
      place={
        more.length
          ? undefined
          : { stepId: spots.stepId, at: `points.${first}` }
      }
      onChange={(color) => changeSpots(photoId, { color })}
    />
  );
}

/** The color picked, how far it reaches, and the way to be rid of it. */
export function SpotOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const picked = usePickedSpot(photoId);
  return (
    <div className="grid grid-cols-1 gap-3">
      <Says>
        {t(
          'Press a place on the photo, then pick its color. What is near it and as light takes it. Drag its ring for how far it reaches.',
        )}
      </Says>
      {picked ? (
        <>
          <SpotColor photoId={photoId} />
          <ValueLine
            id={id}
            name={t('Spread')}
            unit="%"
            value={Math.round(picked.point.spread)}
            least={1}
            most={100}
            toSlider={(at) => at / 100}
            fromSlider={(at) => Math.max(1, Math.round(at * 100))}
            onChange={(spread) => changeSpots(photoId, { spread })}
          />
        </>
      ) : null}
      <BarChip
        disabled={!picked}
        onClick={() => removeSpots(photoId)}
        className="shrink-0 justify-self-start"
      >
        <Trash2Icon className="size-4" />
        {t('Remove color')}
      </BarChip>
    </div>
  );
}

/** The same in a phone's row. */
export function SpotRow({ photoId }: { photoId: string }) {
  const t = useT();
  const picked = usePickedSpot(photoId);
  return picked ? (
    <SpotColor photoId={photoId} />
  ) : (
    <span className="text-(length:--text-ui) whitespace-nowrap text-muted-foreground">
      {t('Press a place on the photo')}
    </span>
  );
}
