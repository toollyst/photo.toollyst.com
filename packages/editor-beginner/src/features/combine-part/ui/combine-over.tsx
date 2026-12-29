'use client';

import { layerFrame, type Photo } from '@photo/editor';

import { LitPart, OnPicture } from '../../../shared/ui/drawn-line';
import { useCombineLook } from '../model/look';

/** What the shapes would be made, outlined over them. */
export function CombineOver({ photo }: { photo: Photo }) {
  const look = useCombineLook((s) => s.look);
  if (look?.photoId !== photo.id) return null;
  return (
    <OnPicture frame={layerFrame(photo)}>
      <g data-combined={look.op}>
        <LitPart d={look.d} />
      </g>
    </OnPicture>
  );
}
