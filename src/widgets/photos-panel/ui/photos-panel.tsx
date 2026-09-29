'use client';

import { ImagesIcon, LoaderCircleIcon, Trash2Icon } from 'lucide-react';
import Image from 'next/image';

import { outputOf, type Photo, usePhotoStore } from '@/src/entities/photo';
import {
  OpenPhotoButton,
  openPhotosFromPicker,
} from '@/src/features/open-photo';
import {
  HistoryIndicator,
  useHistoryStore,
} from '@/src/features/photo-history';
import { formatDimensions, shortenMiddle } from '@/src/shared/lib/format';
import { cn } from '@/src/shared/lib/utils';
import { IconButton } from '@/src/shared/ui/icon-button';
import { Panel } from '@/src/shared/ui/panel';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/src/shared/ui/shadcn/alert-dialog';
import { Button } from '@/src/shared/ui/shadcn/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/src/shared/ui/shadcn/empty';

function RemovePhoto({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const historyOn = useHistoryStore((s) => s.mode === 'on');
  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <IconButton
            size="icon-xs"
            label={`Remove ${photo.name}`}
            icon={<Trash2Icon />}
            className={cn('hover:text-destructive', className)}
          />
        }
      />
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle className="break-all">
            Remove {shortenMiddle(photo.name)}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            The photo and its steps are discarded
            {historyOn ? ' and deleted from this browser' : ''}. Download the
            output first if you need it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={() => usePhotoStore.getState().removePhoto(photo.id)}
          >
            Remove
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function PhotoRow({ photo }: { photo: Photo }) {
  const results = usePhotoStore((s) => s.results[photo.id]);
  const active = usePhotoStore((s) => s.activeId === photo.id);
  const computing = usePhotoStore((s) => s.computing[photo.id] ?? false);
  const historyOn = useHistoryStore((s) => s.mode === 'on');
  const saved = useHistoryStore((s) => s.saved[photo.id] ?? false);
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
            {count} step{count === 1 ? '' : 's'} ·{' '}
            {formatDimensions(output.width, output.height)}
            {computing ? ' · updating' : ''}
          </span>
        </span>
        {historyOn ? (
          <span
            className={cn(
              'rounded-full px-1.5 py-0.5 text-[10.5px] font-medium',
              saved
                ? 'bg-success/10 text-success'
                : 'bg-muted text-muted-foreground',
            )}
          >
            {saved ? 'Saved' : 'Saving'}
          </span>
        ) : null}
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
  const order = usePhotoStore((s) => s.order);
  const photos = usePhotoStore((s) => s.photos);

  return (
    <Panel
      title="Photos"
      meta={
        order.length ? (
          <span className="font-mono text-xs text-muted-foreground">
            {order.length}
          </span>
        ) : null
      }
      actions={
        <>
          <HistoryIndicator />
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
            Restoring saved photos…
          </div>
          <Empty className="photos-empty p-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ImagesIcon />
              </EmptyMedia>
              <EmptyTitle>No photos yet</EmptyTitle>
              <EmptyDescription>
                Open a photo, then add tools to it in order.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" onClick={() => void openPhotosFromPicker()}>
                Open photo
              </Button>
            </EmptyContent>
          </Empty>
        </>
      )}
    </Panel>
  );
}
