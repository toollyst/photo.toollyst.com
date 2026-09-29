'use client';

import type { PhotosProp } from '@photo/engine';
import { PlusIcon, XIcon } from 'lucide-react';
import Image from 'next/image';

import { usePhotoStore } from '@/src/entities/photo';
import { IconButton } from '@/src/shared/ui/icon-button';
import { Button } from '@/src/shared/ui/shadcn/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/src/shared/ui/shadcn/native-select';

type PhotosControlProps = {
  id: string;
  spec: PhotosProp;
  value: string[];
  onChange: (value: string[]) => void;
};

function Thumb({ src }: { src?: string }) {
  return (
    <span className="relative h-7 w-10 shrink-0 overflow-hidden rounded-md border bg-checkerboard">
      {src ? (
        <Image src={src} alt="" fill unoptimized className="object-cover" />
      ) : null}
    </span>
  );
}

/**
 * Picks other open photos, in order, for tools that combine photos. The photo
 * being edited always comes first.
 */
export function PhotosControl({
  id,
  spec,
  value,
  onChange,
}: PhotosControlProps) {
  const activeId = usePhotoStore((s) => s.activeId);
  const photos = usePhotoStore((s) => s.photos);
  const order = usePhotoStore((s) => s.order);
  const choices = order.filter(
    (photoId) => photoId !== activeId && photos[photoId],
  );
  const unused = choices.filter((photoId) => !value.includes(photoId));
  const active = activeId ? photos[activeId] : undefined;

  return (
    <div id={id} className="grid grid-cols-1 gap-1.5">
      <ol className="grid grid-cols-1 gap-1.5">
        <li className="flex min-h-8 items-center gap-2">
          <span className="w-4 shrink-0 font-mono text-[11px] text-muted-foreground">
            1
          </span>
          <Thumb src={active?.source.thumbUrl} />
          <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
            This photo
          </span>
        </li>
        {value.map((photoId, index) => {
          const photo = photos[photoId];
          const replace = (next: string) =>
            onChange(value.map((current, i) => (i === index ? next : current)));
          return (
            <li
              // Slots are positions: the same photo may fill two of them.
              // biome-ignore lint/suspicious/noArrayIndexKey: the index is the slot
              key={`${photoId}-${index}`}
              className="flex min-h-8 items-center gap-2"
            >
              <span className="w-4 shrink-0 font-mono text-[11px] text-muted-foreground">
                {index + 2}
              </span>
              <Thumb src={photo?.source.thumbUrl} />
              <NativeSelect
                size="sm"
                className="min-w-0 flex-1"
                aria-label={`${spec.label} ${index + 2}`}
                value={photoId}
                onChange={(event) => replace(event.target.value)}
              >
                {photo ? null : (
                  <NativeSelectOption value={photoId}>
                    Closed photo
                  </NativeSelectOption>
                )}
                {choices.map((choice) => (
                  <NativeSelectOption key={choice} value={choice}>
                    {photos[choice]?.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <IconButton
                label={`Remove photo ${index + 2}`}
                icon={<XIcon />}
                className="shrink-0"
                onClick={() => onChange(value.filter((_, i) => i !== index))}
              />
            </li>
          );
        })}
      </ol>
      {value.length < spec.max ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!unused.length}
          onClick={() => {
            const next = unused[0];
            if (next) onChange([...value, next]);
          }}
        >
          <PlusIcon data-icon="inline-start" />
          Add a photo
        </Button>
      ) : null}
      {choices.length ? null : (
        <p className="text-xs text-muted-foreground">
          Open more photos to combine them. Drop them anywhere on this page.
        </p>
      )}
    </div>
  );
}
