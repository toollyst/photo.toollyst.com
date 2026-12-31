'use client';

import { type Photo, useT } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { useId } from 'react';

import { useOnlyInside } from '../model/tools/inside';

/** Only what is selected is painted on, while something is. */
export function InsideSwitch({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const inside = useOnlyInside((s) => s.inside);
  if (!photo.area) return null;
  return (
    <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
      <label htmlFor={id} className="text-(length:--text-ui) whitespace-nowrap">
        {t('Only inside the selection')}
      </label>
      <Switch
        id={id}
        data-retouch-inside
        checked={inside}
        onCheckedChange={(next) => useOnlyInside.setState({ inside: next })}
      />
    </div>
  );
}
