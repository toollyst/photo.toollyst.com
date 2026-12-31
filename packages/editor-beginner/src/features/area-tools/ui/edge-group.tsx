'use client';

import { type Photo, useKeepEdge, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { BrushIcon } from 'lucide-react';

import { pressTool } from '../../../shared/lib/photo-layers';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { REFINE_TOOL } from '../../../shared/model/tools/edge-look';
import { AreaSize } from './area-size';
import { EdgeLength } from './edge-line';

/** Keeps what is selected at hand to be refined, while its values show. */
function KeepEdge({ photoId }: { photoId: string }) {
  useKeepEdge(photoId);
  return null;
}

/**
 * How large what is selected is and where, then the two values of its edge
 * used most, however it was selected, and the way to the rest. Faint while
 * nothing is.
 */
export function EdgeGroup({ photo }: { photo: Photo }) {
  const t = useT();
  const frame = useFrame(photo.id);
  return (
    <div className="grid grid-cols-1">
      {photo.area ? <KeepEdge photoId={photo.id} /> : null}
      <AreaSize photoId={photo.id} />
      <div className="flex h-9 items-center gap-2 pointer-coarse:h-11">
        <h3 className="m-0 flex-1 text-xs font-medium whitespace-nowrap">
          {t('Refine selection')}
        </h3>
        <Button
          variant="outline"
          size="sm"
          disabled={!photo.area}
          onClick={() => pressTool(photo.id, REFINE_TOOL)}
          className="h-7 px-2.5 text-xs pointer-coarse:h-11"
        >
          <BrushIcon className="size-3.5" />
          {t('Refine')}
        </Button>
      </div>
      <EdgeLength
        photo={photo}
        of="feather"
        name={t('Soften edge')}
        frame={frame}
      />
      <EdgeLength photo={photo} of="move" name={t('Move edge')} frame={frame} />
    </div>
  );
}
