'use client';

import { layerMaskId } from '@photo/doc';
import {
  MASK_TOOL,
  type Photo,
  switchMask,
  toolCommand,
  useKeyLabels,
  useT,
} from '@photo/editor';
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
} from '@photo/ui/components/context-menu';
import {
  CheckIcon,
  CornerDownRightIcon,
  EyeIcon,
  EyeOffIcon,
  VenetianMaskIcon,
} from 'lucide-react';

import { openMask } from '../../../features/area-tools';
import { onlyOf, onlyWords, switchOnly } from '../../../features/only-below';
import type { StackRow } from '../lib/stack-rows';
import { chooseRow } from '../model/rows';
import { maskOfRow } from './row-mask';

/** What the menu of a row has of its mask, and of being for the layer under it only. */
export function RowMenuExtras({ photo, row }: { photo: Photo; row: StackRow }) {
  const t = useT();
  const keyOf = useKeyLabels();
  const mask = maskOfRow(photo, row);
  const masks = !!layerMaskId(photo, row.key);
  const only = onlyOf(photo, row.key);
  if (!masks && !only) return null;
  return (
    <>
      <ContextMenuSeparator />
      {masks ? (
        <ContextMenuItem
          onClick={() =>
            openMask(photo.id, row.key, () => chooseRow(photo, row))
          }
        >
          <VenetianMaskIcon />
          {mask ? t('Mask') : t('Add a mask')}
          <ContextMenuShortcut>
            {keyOf(toolCommand(MASK_TOOL))}
          </ContextMenuShortcut>
        </ContextMenuItem>
      ) : null}
      {mask?.switches ? (
        <ContextMenuItem onClick={() => switchMask(photo.id, mask.id)}>
          {mask.off ? <EyeIcon /> : <EyeOffIcon />}
          {mask.off ? t('Turn the mask on') : t('Turn the mask off')}
        </ContextMenuItem>
      ) : null}
      {only ? (
        <ContextMenuItem
          disabled={!!only.held}
          data-only-below={only.how}
          onClick={() => switchOnly(photo.id, row.key, { on: !only.on })}
        >
          {only.on ? <CheckIcon /> : <CornerDownRightIcon />}
          {onlyWords(only, t)}
        </ContextMenuItem>
      ) : null}
    </>
  );
}
