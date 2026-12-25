'use client';

import { LoaderCircleIcon } from 'lucide-react';
import { usePhotoStore } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';
import { useDelayed } from '../../../shared/lib/hooks/use-delayed';
import { cn } from '../../../shared/lib/utils';
import { SettledPicture } from '../../../shared/ui/settled-picture';
import { useProposalPreview } from '../lib/use-proposal-preview';
import { useProposalCompare } from '../model/compare';
import { useProposalDrawing } from '../model/drawing';
import { useProposalStore } from '../model/store';

/**
 * The photo as the proposal would leave it, over the stage. It steps aside
 * while the person holds the bar's eye button, and goes with the proposal.
 * Until the first picture is ready the photo itself shows through.
 */
export function ProposalPreview({
  photoId,
  className,
  pictureClassName = 'absolute inset-3',
}: {
  photoId: string;
  className?: string;
  /** Where the picture sits in it: by default a little in from its edges. */
  pictureClassName?: string;
}) {
  const proposed = useProposalStore((s) => photoId in s.proposals);
  const name = usePhotoStore((s) => s.photos[photoId]?.name);
  const holding = useProposalCompare((s) => s.holding);
  const { url, rendering } = useProposalPreview(photoId);
  // A long layer in it says itself how far it is, on the stage.
  const long = useProposalDrawing((s) => !!s[photoId]?.progress);
  const slow = useDelayed(rendering && !long);
  const t = useT();
  if (!proposed) return null;
  return (
    <section
      aria-label={t('Proposed photo')}
      aria-busy={rendering}
      className={cn(
        'absolute inset-0 z-10',
        // Kept in place while held, so letting go never flashes.
        (holding || !url) && 'pointer-events-none',
        className,
      )}
    >
      {url ? (
        <SettledPicture
          url={url}
          alt={t('{name}, as proposed', { name: name ?? t('Photo') })}
          className={cn(pictureClassName, holding && 'invisible')}
        />
      ) : null}
      {slow ? (
        <p
          role="status"
          className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full border bg-background/90 px-2.5 py-1 text-xs font-medium whitespace-nowrap"
        >
          <LoaderCircleIcon className="size-3.5 animate-spin motion-reduce:animate-none" />
          {t('Updating the preview')}
        </p>
      ) : null}
    </section>
  );
}
