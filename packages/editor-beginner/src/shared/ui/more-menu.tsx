'use client';

import {
  LAYER_KEYS,
  msg,
  type Photo,
  runLayerAction,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  type Alignment,
  alignSteps,
  placedBox,
  type Step,
} from '@photo/engine-director';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  EllipsisIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
} from 'lucide-react';

import { useBeginner } from '../model/beginner';
import { BarTile } from './glass';

const ALIGN: {
  how: Alignment;
  label: string;
  icon: typeof AlignStartVerticalIcon;
}[] = [
  { how: 'left', label: msg('Left'), icon: AlignStartVerticalIcon },
  { how: 'center', label: msg('Center'), icon: AlignCenterVerticalIcon },
  { how: 'right', label: msg('Right'), icon: AlignEndVerticalIcon },
  { how: 'top', label: msg('Top'), icon: AlignStartHorizontalIcon },
  { how: 'middle', label: msg('Middle'), icon: AlignCenterHorizontalIcon },
  { how: 'bottom', label: msg('Bottom'), icon: AlignEndHorizontalIcon },
];

/**
 * The bar's ⋯: line the item up on the photo, move it up or down the
 * stack, duplicate or delete it (the layer keys' own actions, on the
 * selection), and every setting in a drawer.
 */
export function MoreMenu({ photo, step }: { photo: Photo; step: Step | null }) {
  const t = useT();
  const setSettings = useBeginner((s) => s.setSettings);
  const act = (action: Parameters<typeof runLayerAction>[1]) =>
    runLayerAction(photo.id, action);
  const movable = step && placedBox(step);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarTile
            label={t('More')}
            icon={<EllipsisIcon className="size-4" />}
          />
        }
      />
      <DropdownMenuContent align="end" className="w-56">
        {movable ? (
          <>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <AlignCenterVerticalIcon />
                {t('Align on the photo')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {ALIGN.map(({ how, label, icon: Icon }) => (
                  <DropdownMenuItem
                    key={how}
                    onClick={() =>
                      usePhotoStore
                        .getState()
                        .edit(photo.id, (now) =>
                          alignSteps(now, [step.id], how),
                        )
                    }
                  >
                    <Icon />
                    {t(label)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem onClick={() => act('up')}>
          <ArrowUpIcon />
          {t('Bring forward')}
          <DropdownMenuShortcut>{LAYER_KEYS.up}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => act('down')}>
          <ArrowDownIcon />
          {t('Send backward')}
          <DropdownMenuShortcut>{LAYER_KEYS.down}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => act('duplicate')}>
          <CopyIcon />
          {t('Duplicate')}
          <DropdownMenuShortcut>{LAYER_KEYS.duplicate}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => act('delete')}>
          <Trash2Icon />
          {t('Delete')}
          <DropdownMenuShortcut>{LAYER_KEYS.delete}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setSettings(true)}>
          <SlidersHorizontalIcon />
          {t('All settings')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
