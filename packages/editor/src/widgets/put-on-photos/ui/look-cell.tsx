'use client';

import { Spinner } from '@photo/ui/components/spinner';
import { ImageIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';

import { photoThumbUrl, usePhotoStore } from '../../../entities/photo';
import { useWorksStore, useWorkThumb } from '../../../entities/work';
import { Image } from '../../../shared/host';
import { useT } from '../../../shared/i18n';
import { useDelayed } from '../../../shared/lib/hooks/use-delayed';
import { cn } from '../../../shared/lib/utils';
import { passedBy } from '../lib/words';
import type { Look } from '../model/looks';

/** A picture the engine drew, as large as its place holds. */
export function Drawn({
  picture,
  className,
}: {
  picture: ImageBitmap;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext('2d')?.drawImage(picture, 0, 0);
  }, [picture]);
  return <canvas ref={ref} aria-hidden className={className} />;
}

/** The photo as Home shows it, until it is drawn. */
export function Thumb({ id, className }: { id: string; className?: string }) {
  const open = usePhotoStore((s) => {
    const photo = s.photos[id];
    return photo && photoThumbUrl(photo, s.results[id]);
  });
  const kept = useWorksStore(
    (s) => s.works?.find((work) => work.id === id)?.picture ?? null,
  );
  const thumb = useWorkThumb(id, open ? null : kept);
  const url = open ?? thumb;
  return url ? (
    <Image src={url} alt="" fill unoptimized className={className} />
  ) : (
    <ImageIcon aria-hidden className="size-6 text-faint" />
  );
}

/** One photo with the edits on it; held, as it was. */
export function LookCell({
  id,
  name,
  look,
  className,
}: {
  id: string;
  name: string;
  look: Look | undefined;
  className?: string;
}) {
  const t = useT();
  const [held, setHeld] = useState(false);
  const isSlow = useDelayed(!look?.failed && (look?.waits ?? true));
  const picture = held ? look?.before : look?.after;
  const letGo = () => setHeld(false);
  return (
    <button
      type="button"
      data-paste-look={id}
      aria-label={t('{name}: hold to see it before', { name })}
      aria-pressed={held}
      aria-busy={!look?.failed && (look?.waits ?? true)}
      title={name}
      onPointerDown={() => setHeld(true)}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onPointerLeave={letGo}
      onBlur={letGo}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        setHeld(true);
      }}
      onKeyUp={letGo}
      className={cn(
        'relative grid min-h-0 min-w-0 touch-manipulation place-items-center overflow-hidden rounded-lg bg-muted outline-none select-none [-webkit-touch-callout:none] focus-visible:ring-[3px] focus-visible:ring-ring',
        className,
      )}
    >
      {picture ? (
        <Drawn
          picture={picture}
          className="absolute inset-0 size-full object-contain"
        />
      ) : (
        <Thumb id={id} className="object-contain" />
      )}
      {/* Its place is over the picture: nothing moves as it comes and goes. */}
      <span
        className={cn(
          'absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-2xs whitespace-nowrap text-white',
          !held && !look?.failed && 'invisible',
        )}
      >
        {look?.failed ? t('Couldn’t be read') : t('Before')}
      </span>
      {look?.skipped?.length && !held ? (
        <span
          title={passedBy(new Map([[id, look.skipped]]), t) ?? undefined}
          className="absolute right-2 bottom-2 rounded-full bg-black/60 px-2 py-0.5 text-2xs whitespace-nowrap text-white"
        >
          {look.skipped.length === 1
            ? t('1 step passed by')
            : t('{count} steps passed by', { count: look.skipped.length })}
        </span>
      ) : null}
      {isSlow ? (
        <Spinner className="absolute top-2 right-2 size-4 rounded-full bg-black/50 p-0.5 text-white" />
      ) : null}
    </button>
  );
}
