'use client';

import { toolOf, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { PointsButton } from '../../../shared/ui/points-button';
import { BUCKET } from '../model/bucket';

/** A live paint is painted with the bucket, and its lines go on being lines. */
function LivePaintPart({ photoId }: { photoId: string }) {
  const t = useT();
  const tool = toolOf(BUCKET);
  if (!tool) return null;
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <Button
        variant="outline"
        data-bucket-tool
        onClick={() => pressTool(photoId, BUCKET)}
        className="h-9 w-full justify-start gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
      >
        <tool.icon className="size-4 text-muted-foreground" />
        {t(tool.name)}
      </Button>
      <PointsButton photoId={photoId} />
    </div>
  );
}

export const livePaintPart: OwnPart = {
  id: 'live-paint',
  when: ({ toolId }) => toolId === 'layer:live-paint',
  Part: ({ photo }) => <LivePaintPart photoId={photo.id} />,
  omit: ['fills', 'edges'],
};
