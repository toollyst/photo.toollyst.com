'use client';

import { type Alignment, alignSteps, placedBox, type Step } from '@photo/doc';
import {
  cn,
  LAYER_KEYS,
  layerFrame,
  msg,
  PhoneSheet,
  type Photo,
  pictureAspect,
  runLayerAction,
  useIsPhone,
  useKeyLabels,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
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
import { type ReactNode, useState } from 'react';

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

const align = (photo: Photo, step: Step, how: Alignment) =>
  usePhotoStore.getState().edit(photo.id, (now) =>
    alignSteps(now, [step.id], how, {
      frame: layerFrame(photo),
      pictureAspect,
    }),
  );

/** A row of the phone's sheet: a whole line for a finger. */
function SheetRow({
  icon,
  label,
  destructive,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  destructive?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      onClick={onClick}
      className={cn(
        'h-12 w-full justify-start gap-3 rounded-(--radius-sheet-row) px-3 text-sm font-normal whitespace-nowrap',
        destructive && 'text-destructive',
      )}
    >
      {icon}
      {label}
    </Button>
  );
}

/**
 * The ⋯ on a phone: the same actions in a sheet from the bottom, lining up
 * as a row of icons.
 */
function MoreSheet({ photo, step }: { photo: Photo; step: Step | null }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const setSettings = useBeginner((s) => s.setSettings);
  const act = (action: Parameters<typeof runLayerAction>[1]) => {
    setOpen(false);
    runLayerAction(photo.id, action);
  };
  const movable = step && placedBox(step);
  return (
    <>
      <BarTile
        label={t('More')}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        icon={<EllipsisIcon className="size-4" />}
      />
      <PhoneSheet title={t('More')} open={open} onOpenChange={setOpen}>
        {movable ? (
          <section aria-label={t('Align on the photo')} className="mb-2">
            <h3 className="px-1 pb-2 text-xs font-medium whitespace-nowrap text-muted-foreground">
              {t('Align on the photo')}
            </h3>
            <div className="grid grid-cols-6 gap-1.5">
              {ALIGN.map(({ how, label, icon: Icon }) => (
                <Button
                  key={how}
                  variant="secondary"
                  aria-label={t(label)}
                  title={t(label)}
                  onClick={() => align(photo, step, how)}
                  className="h-11 rounded-lg px-0"
                >
                  <Icon />
                </Button>
              ))}
            </div>
          </section>
        ) : null}
        <SheetRow
          icon={<ArrowUpIcon />}
          label={t('Bring forward')}
          onClick={() => act('up')}
        />
        <SheetRow
          icon={<ArrowDownIcon />}
          label={t('Send backward')}
          onClick={() => act('down')}
        />
        <SheetRow
          icon={<CopyIcon />}
          label={t('Duplicate')}
          onClick={() => act('duplicate')}
        />
        <SheetRow
          icon={<Trash2Icon />}
          label={t('Delete')}
          destructive
          onClick={() => act('delete')}
        />
        <SheetRow
          icon={<SlidersHorizontalIcon />}
          label={t('All settings')}
          onClick={() => {
            setOpen(false);
            setSettings(true);
          }}
        />
      </PhoneSheet>
    </>
  );
}

/**
 * The bar's ⋯: line the item up on the photo, move it up or down the
 * stack, duplicate or delete it (the layer keys' own actions, on the
 * selection), and every setting beside the bar. On a phone, in a sheet.
 */
export function MoreMenu({
  photo,
  step,
  settings = true,
}: {
  photo: Photo;
  step: Step | null;
  /** Offers every setting beside the bar; not where they show already. */
  settings?: boolean;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const phone = useIsPhone();
  const setSettings = useBeginner((s) => s.setSettings);
  if (phone) return <MoreSheet photo={photo} step={step} />;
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
            // In the column it has a finger's room.
            className={settings ? undefined : 'pointer-coarse:size-11'}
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
                    onClick={() => align(photo, step, how)}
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
          <DropdownMenuShortcut>{keyOf(LAYER_KEYS.up.id)}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => act('down')}>
          <ArrowDownIcon />
          {t('Send backward')}
          <DropdownMenuShortcut>
            {keyOf(LAYER_KEYS.down.id)}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => act('duplicate')}>
          <CopyIcon />
          {t('Duplicate')}
          <DropdownMenuShortcut>
            {keyOf(LAYER_KEYS.duplicate.id)}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => act('delete')}>
          <Trash2Icon />
          {t('Delete')}
          <DropdownMenuShortcut>
            {keyOf(LAYER_KEYS.delete.id)}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        {settings ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setSettings(true)}>
              <SlidersHorizontalIcon />
              {t('All settings')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
