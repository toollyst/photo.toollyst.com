'use client';

import { type Photo, shortenMiddle, useEscape, useT } from '@photo/editor';

import {
  endPattern,
  useEditedPattern,
} from '../../../shared/model/tools/pattern-edit';
import { BarChip, GlassBar } from '../../../shared/ui/glass';

/** A name in the bar this long at the most: it is whole among the layers. */
const NAME = 22;

/** Over the photo while a pattern is changed: which, and the end of it. */
export function PatternBar({ photo }: { photo: Photo }) {
  const t = useT();
  const editing = useEditedPattern(photo.id);
  useEscape('tool', () => {
    if (!editing) return false;
    endPattern(photo.id);
    return true;
  });
  if (!editing) return null;
  const name = photo.groups[editing.swatch]?.name ?? '';
  return (
    <GlassBar
      label={t('Edit pattern')}
      data-pattern-bar
      className="gap-1 rounded-[10px] p-1 pl-3"
    >
      <p className="m-0 text-xs whitespace-nowrap" title={name}>
        {t('Editing {name}', { name: shortenMiddle(t(name), NAME) })}
      </p>
      <BarChip
        onClick={() => endPattern(photo.id)}
        className="h-7 px-2.5 text-xs text-foreground"
      >
        {t('Done')}
      </BarChip>
    </GlassBar>
  );
}
