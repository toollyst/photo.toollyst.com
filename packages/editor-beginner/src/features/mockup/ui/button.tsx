'use client';

import { type Photo, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import { pressTool } from '../../../shared/lib/photo-layers';
import { MOCKUP } from '../../../shared/model/tools/mockup';
import { canLay } from '../model/mockup';

/** With the values of what is selected, one or several: takes the tool that lays it on something in the photo. */
export function MockupButton({ photo }: { photo: Photo }) {
  const t = useT();
  if (!canLay(photo.id)) return null;
  return (
    <div className="pt-2 pr-6 pointer-coarse:pr-11">
      <Button
        variant="outline"
        data-mockup
        onClick={() => pressTool(photo.id, MOCKUP)}
        className="h-9 w-full min-w-0 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
      >
        {t('Lay it on something in the photo')}
      </Button>
    </div>
  );
}
