'use client';

import { useT, useTools } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import { pressTool } from '../../../shared/lib/photo-layers';
import {
  REFINE_TOOL,
  TRANSFORM_TOOL,
} from '../../../shared/model/tools/edge-look';
import { ThingCard } from '../../../shared/ui/thing-card';
import { pressFind } from '../model/find';

const SUBJECT = ['subject'] as const;

/** Nothing is selected to refine: the ways to select something. */
export function SelectFirst({ photoId }: { photoId: string }) {
  const t = useT();
  const last = useTools((s) => s.last.area);
  return (
    <div
      role="status"
      data-select-first=""
      className="grid grid-cols-1 gap-2 rounded-lg bg-accent p-3"
    >
      <p className="m-0 text-xs [overflow-wrap:anywhere]">
        {t('Select something first.', undefined, 'area')}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          className="pointer-coarse:h-11"
          onClick={() =>
            pressTool(
              photoId,
              last && last !== REFINE_TOOL && last !== TRANSFORM_TOOL
                ? last
                : 'select-rect',
            )
          }
        >
          {t('Draw it')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="pointer-coarse:h-11"
          onClick={() =>
            void pressFind(photoId, 'subject', { shift: false, alt: false })
          }
        >
          {t('Subject')}
        </Button>
      </div>
      <ThingCard photoId={photoId} things={SUBJECT} />
    </div>
  );
}
