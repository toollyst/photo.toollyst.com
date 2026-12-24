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

/** Whether the column shows in a window of this width. */
export function useColumnShown(photoId: string, windowWidth: number): boolean {
  const held = useHeldTool(photoId);
  const state = useColumn();
  return columnShown(state, windowWidth, held);
}

/** Folds the column, or opens it: at the end of the top bar. */
export function ColumnButton({
  photoId,
  windowWidth,
}: {
  photoId: string;
  windowWidth: number;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const shown = useColumnShown(photoId, windowWidth);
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
