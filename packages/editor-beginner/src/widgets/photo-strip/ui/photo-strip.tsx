'use client';

import {
  changeTogether,
  closePhoto,
  cn,
  photoThumbUrl,
  switchPhoto,
  usePhotoStore,
  useT,
  useTogether,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { IconButton } from '@photo/ui-fields';
import { ChevronDownIcon, Columns2Icon, Link2Icon, XIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { putBeside } from '../../../features/beside';
import { fading, useAside } from '../../../shared/lib/use/use-aside';
import { useWindowHeight } from '../../../shared/lib/use/use-layout';
import { foldStrip, LOW, useStrip } from '../../../shared/model/strip';

/** One open photo: pressed, it shows; its × closes it. */
function Thumb({
  photoId,
  shown,
  beside,
  onPick,
}: {
  photoId: string;
  shown: boolean;
  /** It can be put beside the one that shows. */
  beside?: boolean;
  onPick?: () => void;
}) {
  const t = useT();
  const name = usePhotoStore((s) => s.photos[photoId]?.name ?? '');
  const picture = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return photo && photoThumbUrl(photo, s.results[photoId]);
  });
  const ref = useRef<HTMLLIElement>(null);
  // Wherever it is told to show from, it is in sight here.
  useEffect(() => {
    if (shown)
      ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [shown]);
  return (
    <li ref={ref} className="group relative shrink-0">
      <button
        type="button"
        aria-label={name}
        title={name}
        data-open-photo={photoId}
        aria-current={shown || undefined}
        onClick={() => {
          switchPhoto(photoId);
          onPick?.();
        }}
        className="relative block h-13 w-17 overflow-hidden rounded-md bg-checkerboard opacity-70 outline-none after:absolute after:inset-0 after:rounded-md after:ring-inset hover:opacity-100 focus-visible:after:ring-2 focus-visible:after:ring-ring aria-current:opacity-100 aria-current:after:ring-2 aria-current:after:ring-brand in-data-[strip=top]:h-11 in-data-[strip=top]:w-15"
      >
        {picture ? (
          <Image
            src={picture}
            alt=""
            fill
            unoptimized
            className="object-cover"
          />
        ) : null}
      </button>
      {/* Its place is always there; for a finger, only on the one that shows. */}
      <button
        type="button"
        aria-label={t('Close {name}', { name })}
        onClick={() => void closePhoto(photoId)}
        className={cn(
          'absolute top-0.5 right-0.5 grid size-5 place-items-center rounded-full bg-black/60 text-white opacity-0 outline-none group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring',
          // A finger's room round the same mark.
          'pointer-coarse:invisible pointer-coarse:after:absolute pointer-coarse:after:-inset-3',
          shown && 'pointer-coarse:visible pointer-coarse:opacity-100',
        )}
      >
        <XIcon className="size-3" />
      </button>
      {beside && !shown ? (
        <button
          type="button"
          aria-label={t('{name} beside this photo', { name })}
          title={t('Put beside this photo')}
          onClick={() => putBeside(photoId)}
          className="absolute right-0.5 bottom-0.5 grid size-5 place-items-center rounded-full bg-black/60 text-white opacity-0 outline-none group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:hidden"
        >
          <Columns2Icon className="size-3" />
        </button>
      ) : null}
    </li>
  );
}

function Thumbs({
  photoId,
  beside,
  onPick,
}: {
  photoId: string;
  beside?: boolean;
  onPick?: () => void;
}) {
  const t = useT();
  const tabs = usePhotoStore((s) => s.tabs);
  return (
    <ul
      aria-label={t('Open photos')}
      className="m-0 flex h-full min-w-0 flex-1 list-none items-center gap-2 overflow-x-auto px-3 py-0 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
    >
      {tabs.map((id) => (
        <Thumb
          key={id}
          photoId={id}
          shown={id === photoId}
          beside={beside}
          onPick={onPick}
        />
      ))}
    </ul>
  );
}

/** Whether there is a strip of the open photos: two or more, room, not folded. */
export function useStripShown(): boolean {
  const several = usePhotoStore((s) => s.tabs.length > 1);
  const folded = useStrip((s) => s.folded);
  const height = useWindowHeight();
  return several && !folded && height >= LOW;
}

/**
 * The open photos along the bottom of the stage, or lower at its `top` (a
 * phone, whose bottom is the hand's), to go between them and close them.
 */
export function PhotoStrip({
  photoId,
  at = 'bottom',
  className,
}: {
  photoId: string;
  at?: 'top' | 'bottom';
  className?: string;
}) {
  const t = useT();
  const together = useTogether();
  const bar = useRef<HTMLElement>(null);
  const aside = useAside(bar);
  return (
    <nav
      ref={bar}
      data-strip={at}
      aria-label={t('Open photos')}
      className={cn(
        'flex shrink-0 items-center bg-sidebar pr-2',
        at === 'top' ? 'h-12 border-b' : 'h-18 border-t',
        fading(aside),
        className,
      )}
    >
      <Thumbs photoId={photoId} beside={at === 'bottom'} />
      <IconButton
        label={t('Change all open photos together')}
        aria-pressed={together}
        onClick={() => changeTogether(!together)}
        icon={<Link2Icon className="size-4" />}
        className={cn(
          'pointer-coarse:size-11',
          together &&
            'bg-brand text-brand-foreground hover:bg-brand/90 hover:text-brand-foreground',
        )}
      />
      <IconButton
        label={t('Hide the open photos')}
        onClick={() => foldStrip(true)}
        icon={
          <ChevronDownIcon
            className={cn('size-4', at === 'top' && 'rotate-180')}
          />
        }
        className="pointer-coarse:size-11"
      />
    </nav>
  );
}

/**
 * Which of the open photos this is ("3/30"), on the top bar (over a phone's
 * photo) while they have no strip: it brings the strip back, or in a low window shows them
 * over the photo until one is picked.
 */
export function StripButton({ photoId }: { photoId: string }) {
  const t = useT();
  const tabs = usePhotoStore((s) => s.tabs);
  const shown = useStripShown();
  const low = useWindowHeight() < LOW;
  const [open, setOpen] = useState(false);
  if (tabs.length < 2 || shown) return null;
  const at = `${tabs.indexOf(photoId) + 1}/${tabs.length}`;
  const label = t('Open photos, {at}', { at });
  // Over a phone's photo it is on the line of the name, 40 px high: a finger's
  // 44 begin at its top.
  const look =
    'px-2 whitespace-nowrap tabular-nums text-muted-foreground max-sm:h-10 max-sm:min-w-11 pointer-coarse:h-11 pointer-coarse:min-w-11 max-sm:pointer-coarse:pb-1';
  if (!low) {
    return (
      <Button
        variant="ghost"
        size="sm"
        aria-label={label}
        onClick={() => foldStrip(false)}
        className={look}
      >
        {at}
      </Button>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={label}
            className={look}
          />
        }
      >
        {at}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="h-18 w-[min(92vw,32rem)] flex-row p-0"
      >
        <Thumbs photoId={photoId} onPick={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}
