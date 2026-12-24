'use client';

import { useHeldTool, useKeyLabels, useT } from '@photo/editor';
import { IconButton } from '@photo/ui-fields';
import { PanelRightCloseIcon, PanelRightOpenIcon } from 'lucide-react';

import {
  columnShown,
  toggleColumn,
  useColumn,
} from '../../../shared/model/column';
import { COLUMN_KEY } from '../../../shared/model/column-key';

/** Whether the column shows; `narrow`: in a window it starts folded in. */
export function useColumnShown(photoId: string, narrow: boolean): boolean {
  const held = useHeldTool(photoId);
  const state = useColumn();
  return columnShown(state, narrow, held);
}

/** Folds the column, or opens it: at the end of the top bar. */
export function ColumnButton({
  photoId,
  shown,
}: {
  photoId: string;
  shown: boolean;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  return (
    <IconButton
      label={shown ? t('Hide the properties') : t('Show the properties')}
      shortcut={keyOf(COLUMN_KEY.id)}
      aria-expanded={shown}
      onClick={() => toggleColumn(photoId)}
      icon={
        shown ? (
          <PanelRightCloseIcon className="size-4" />
        ) : (
          <PanelRightOpenIcon className="size-4" />
        )
      }
      className="size-8 rounded-lg text-muted-foreground pointer-coarse:size-11"
    />
  );
}
