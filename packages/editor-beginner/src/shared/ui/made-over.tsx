'use client';

import { layerFrame, type Photo } from '@photo/editor';

import { useMadeLook } from '../model/made-look';
import { DrawnLine, LitPart, OnPicture } from './stage/drawn-line';

/** What shapes would be made into, outlined over them. */
export function MadeOver({ photo }: { photo: Photo }) {
  const look = useMadeLook((s) => s.look);
  if (look?.photoId !== photo.id || !look.d) return null;
  return (
    <OnPicture frame={layerFrame(photo)}>
      <g data-made={look.by}>
        {look.d === look.lit ? (
          <LitPart d={look.d} />
        ) : (
          <DrawnLine d={look.d} />
        )}
      </g>
    </OnPicture>
  );
}
