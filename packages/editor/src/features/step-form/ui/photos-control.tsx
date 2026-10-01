'use client';

import type { PhotosProp } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { PlusIcon, XIcon } from 'lucide-react';
import { usePhotoStore } from '../../../entities/photo';
import { Image } from '../../../shared/host';
import { IconButton } from '../../../shared/ui/icon-button';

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
 * being edited comes first, unless the prop only reads others (a placed logo).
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
  const selfFirst = spec.selfFirst !== false;
  /** Slot numbers as shown: this photo is 1 when it comes first. */
  const slot = (index: number) => index + (selfFirst ? 2 : 1);
  const slotLabel = (index: number) =>
    !selfFirst && spec.max === 1 ? spec.label : `${spec.label} ${slot(index)}`;

  return (
    <div id={id} className="grid grid-cols-1 gap-1.5">
      <ol className="grid grid-cols-1 gap-1.5">
        {selfFirst ? (
          <li className="flex min-h-8 items-center gap-2">
            <span className="w-4 shrink-0 font-mono text-[11px] text-muted-foreground">
              1
            </span>
            <Thumb src={active?.source.thumbUrl} />
            <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
              This photo
            </span>
          </li>
        ) : null}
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
              {spec.max > 1 ? (
                <span className="w-4 shrink-0 font-mono text-[11px] text-muted-foreground">
                  {slot(index)}
                </span>
              ) : null}
              <Thumb src={photo?.source.thumbUrl} />
              <NativeSelect
                size="sm"
                className="min-w-0 flex-1"
                aria-label={slotLabel(index)}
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
                label={
                  selfFirst
                    ? `Remove photo ${slot(index)}`
                    : `Remove ${slotLabel(index).toLowerCase()}`
                }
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
          {selfFirst
            ? 'Open more photos to combine them. Drop them anywhere on this page.'
            : 'Open the picture next to this photo to place it. Drop it anywhere on this page.'}
        </p>
      )}
    </div>
  );
}
