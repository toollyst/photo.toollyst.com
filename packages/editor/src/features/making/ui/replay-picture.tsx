'use client';

import { usePhotoStore } from '../../../entities/photo';
import { Image } from '../../../shared/host';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { useReplayPicture } from '../lib/use-replay-picture';
import { useReplayStore } from '../model/replay';

/**
 * The photo as it stood at the moment being replayed, over the stage. Until
 * the first picture is ready the photo itself shows through, and each
 * moment stays until the next is drawn, so stepping never flashes.
 */
export function ReplayPicture({
  photoId,
  className,
  pictureClassName = 'absolute inset-3',
}: {
  photoId: string;
  className?: string;
  /** Where the picture sits in it: by default a little in from its edges. */
  pictureClassName?: string;
}) {
  const watching = useReplayStore((s) => s.photoId === photoId);
  const at = useReplayStore((s) => s.at);
  const name = usePhotoStore((s) => s.photos[photoId]?.name);
  const { url, rendering } = useReplayPicture(photoId);
  const t = useT();
  if (!watching) return null;
  return (
    <section
      aria-label={t('How it was made')}
      aria-busy={rendering}
      className={cn(
        'pointer-events-none absolute inset-0 z-10',
        url && 'bg-checkerboard',
        className,
      )}
    >
      {url ? (
        <div className={pictureClassName}>
          <Image
            src={url}
            alt={t('{name}, after step {step}', {
              name: name ?? t('Photo'),
              step: at + 1,
            })}
            fill
            unoptimized
            className="object-contain"
          />
        </div>
      ) : null}
    </section>
  );
}
