'use client';

import {
  boxOn,
  flatAt,
  follow,
  pickPoint,
  StepPlaces,
  stepPlaces,
  type ToolStageProps,
  useT,
} from '@photo/editor';
import type { PathData } from '@photo/engine';
import { useState } from 'react';

import type { Place } from '../../../shared/lib/stage/stage-places';
import { usePlaced } from '../lib/use-placed';
import { write } from '../model/write';
import { PlaceSurface } from './place-surface';

const PATH = 'layer.path';
/** A press goes this far (CSS px) before it draws a line. */
const SLOP = 6;

/**
 * Lines the blur goes along, drawn on the photo: a drag where nothing is
 * draws one more, from the press to where it is let go of. By the keys, one
 * place and then the other. Those there already are dragged as ever.
 */
export function LineStage({ photoId, image }: ToolStageProps) {
  const t = useT();
  const step = usePlaced(photoId, 'path');
  /** Where a line drawn by the keys starts. */
  const [first, setFirst] = useState<Place | null>(null);
  if (!step) return null;
  const places = stepPlaces(step);
  const own = places.find((place) => place.type === 'path');
  const before: PathData = own?.path ?? [];
  const draw = (from: Place, to: Place) => {
    write(photoId, step.id, PATH, [
      ...before,
      { closed: false, points: [from, to] },
    ]);
    pickPoint(step.id, { subpath: before.length, point: 1 });
  };
  return (
    <PlaceSurface
      label={
        first
          ? t('Press where the line ends.')
          : t('Drag along the way something moves to draw a line.')
      }
      onPress={(event, from) => {
        const box = boxOn(event.currentTarget);
        setFirst(null);
        follow(event, {
          slop: SLOP,
          move: (moved) =>
            draw(from, {
              x: (flatAt(moved).x - box.left) / box.width,
              y: (flatAt(moved).y - box.top) / box.height,
            }),
        });
      }}
      onEnter={(at) => {
        if (first) draw(first, at);
        setFirst(first ? null : at);
      }}
    >
      <StepPlaces
        photoId={photoId}
        stepId={step.id}
        places={places}
        image={image}
      />
      {first ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute size-3 -translate-1/2 rounded-xs border-2 border-brand bg-white"
          style={{ left: `${first.x * 100}%`, top: `${first.y * 100}%` }}
        />
      ) : null}
    </PlaceSurface>
  );
}
