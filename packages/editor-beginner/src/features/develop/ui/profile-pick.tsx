'use client';

import { toggleTool, useT } from '@photo/editor';
import { ChevronRightIcon } from 'lucide-react';

import { OPENS, PROFILE_BROWSER } from '../../../shared/model/tools/pick-grid';
import { PROFILE, specOf } from '../lib/groups';

/**
 * The look under every value, on Light's own line, so it is said without a
 * row of its own; pressed, all of them show on the photo to pick from. Its
 * word is only read where the line is short.
 */
export function ProfilePick({
  photoId,
  value,
}: {
  photoId: string;
  value: string;
}) {
  const t = useT();
  const spec = specOf(PROFILE);
  if (spec?.type !== 'select') return null;
  const label = spec.options.find((option) => option.value === value)?.label;
  return (
    <button
      type="button"
      {...{ [OPENS]: PROFILE_BROWSER }}
      onClick={() => toggleTool(photoId, PROFILE_BROWSER)}
      className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md pl-1.5 text-xs whitespace-nowrap text-muted-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/30 pointer-coarse:h-11"
    >
      <span className="@max-[16.5rem]:sr-only">{t('Profile')}</span>
      <span className="text-foreground">{label ? t(label) : value}</span>
      <ChevronRightIcon className="size-3.5" />
    </button>
  );
}
