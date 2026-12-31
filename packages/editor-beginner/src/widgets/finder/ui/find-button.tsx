'use client';

import { useKeyLabels, useT } from '@photo/editor';
import { SearchIcon } from 'lucide-react';
import { FIND_ANY_KEY } from '../../../shared/model/find-key';
import { useBeginner } from '../../../shared/model/stage/beginner';
import { BarTile, notHeld } from '../../../shared/ui/glass';

/** Opens the finder, for those who don't know its key yet. */
export function FindButton() {
  const t = useT();
  const open = useBeginner((s) => s.sheet === 'find');
  return (
    <BarTile
      label={t('Find a command')}
      shortcut={useKeyLabels()(FIND_ANY_KEY.id)}
      pressed={open}
      icon={<SearchIcon className="size-4" />}
      onKeyDown={notHeld}
      onClick={() => useBeginner.getState().setSheet(open ? null : 'find')}
      className="size-8 pointer-coarse:size-11"
    />
  );
}
