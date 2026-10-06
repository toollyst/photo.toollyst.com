'use client';

import {
  DownloadAllButton,
  formatDimensions,
  NewCanvasButton,
  OpenPhotoButton,
  openPhotosFromPicker,
  outputOf,
  Panel,
  type Photo,
  shortenMiddle,
  useHistoryStore,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { hostWords, Image } from '@photo/editor/host';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@photo/ui/components/alert-dialog';
import { Button } from '@photo/ui/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@photo/ui/components/empty';
import { cn } from '@photo/ui/lib/utils';
import { IconButton } from '@photo/ui-fields';
import { ImagesIcon, LoaderCircleIcon, Trash2Icon } from 'lucide-react';

function RemovePhoto({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const historyOn = useHistoryStore((s) => s.mode === 'on');
  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <IconButton
            size="icon-xs"
            label={t('Remove {name}', { name: photo.name })}
            icon={<Trash2Icon />}
            className={cn('hover:text-destructive', className)}
          />
        }
      />
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle className="break-all">
            {t('Remove {name}?', { name: shortenMiddle(photo.name) })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {historyOn
              ? t(
                  'The photo and its layers are discarded and deleted from {device}. Download the output first if you need it.',
                  { device: t(hostWords().device) },
                )
              : t(
                  'The photo and its layers are discarded. Download the output first if you need it.',
                )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={() => usePhotoStore.getState().removePhoto(photo.id)}
          >
            {t('Remove')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function PhotoRow({ photo }: { photo: Photo }) {
  const t = useT();
  const results = usePhotoStore((s) => s.results[photo.id]);
  const active = usePhotoStore((s) => s.activeId === photo.id);
  const computing = usePhotoStore((s) => s.computing[photo.id] ?? false);
  const output = outputOf(photo, results);
  const count = photo.steps.length;

  return (
    <li className="group/photo relative min-w-0">
      <button
        type="button"
        aria-current={active}
        onClick={() => usePhotoStore.getState().openPhoto(photo.id)}
        className="flex w-full items-center gap-2.5 rounded-xl p-1.5 pr-9 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40 aria-[current=true]:bg-brand/10"
      >
        <span className="relative size-9 shrink-0 overflow-hidden rounded-lg border bg-checkerboard">
          <Image
            src={output.thumbUrl}
            alt=""
            fill
            unoptimized
            className="object-cover"
          />
          {/* Over the thumbnail, so the text beside it never reflows. */}
          {computing ? (
            <span className="absolute inset-0 grid place-items-center bg-background/60">
              <LoaderCircleIcon className="size-4 animate-spin text-muted-foreground" />
              <span className="sr-only">{t('Updating')}</span>
            </span>
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block text-sm font-medium [overflow-wrap:anywhere]',
              active && 'text-brand',
            )}
          >
            {photo.name}
          </span>
          <span className="block font-mono text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
            {count === 1 ? t('1 layer') : t('{count} layers', { count })} ·{' '}
            {formatDimensions(output.width, output.height)}
          </span>
        </span>
      </button>
      <RemovePhoto
        photo={photo}
        className="absolute top-1/2 right-1 -translate-y-1/2 opacity-0 group-focus-within/photo:opacity-100 group-hover/photo:opacity-100 max-lg:opacity-100"
      />
    </li>
  );
}

export function PhotosPanel({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  const t = useT();
  const order = usePhotoStore((s) => s.order);
  const photos = usePhotoStore((s) => s.photos);

  return (
    <Panel
      title={t('Photos')}
      meta={
        order.length ? (
          <span className="font-mono text-xs text-muted-foreground">
            {order.length}
          </span>
        ) : null
      }
      actions={
        <>
          <DownloadAllButton />
          <NewCanvasButton />
          <OpenPhotoButton />
        </>
      }
      className={className}
      style={style}
    >
      {order.length ? (
        <ul className="grid grid-cols-1 gap-0.5">
          {order.map((id) =>
            photos[id] ? <PhotoRow key={id} photo={photos[id]} /> : null,
          )}
        </ul>
      ) : (
        <>
          {/* Shown instead of the empty state while saved photos load. */}
          <div
            role="status"
            className="photos-restoring flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground"
          >
            <LoaderCircleIcon className="size-5 animate-spin" />
            {t('Restoring saved photos…')}
          </div>
          <Empty className="photos-empty p-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ImagesIcon />
              </EmptyMedia>
              <EmptyTitle>{t('No photos yet')}</EmptyTitle>
              <EmptyDescription>
                {t('Open a photo, then add tools to it in order.')}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" onClick={() => void openPhotosFromPicker()}>
                {t('Open photo')}
              </Button>
            </EmptyContent>
          </Empty>
        </>
      )}
    </Panel>
  );
}
