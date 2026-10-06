'use client';

import {
  leaveSamples,
  showSamples,
  usePhotoStore,
  useSamplesStore,
  useT,
} from '@photo/editor';
import { cn } from '@photo/ui/lib/utils';
import { HomeIcon, ImagesIcon, LayoutGridIcon } from 'lucide-react';

const itemClass =
  'flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 aria-selected:bg-background aria-selected:text-foreground aria-selected:shadow-sm [&_svg]:size-4';

/**
 * Quick has no tabs: this row moves between Start, Samples and the photos
 * you have open, so a sample or a photo never leaves you stuck.
 */
export function QuickNav({ className }: { className?: string }) {
  const t = useT();
  const activeId = usePhotoStore((s) => s.activeId);
  const tabs = usePhotoStore((s) => s.tabs);
  const photos = usePhotoStore((s) => s.photos);
  const samples = useSamplesStore((s) => s.open);
  const open = Object.keys(photos);
  // Back to the photo you were on: the last tab, else any open photo.
  const last = [...tabs].reverse().find((id) => photos[id]) ?? open[0];

  return (
    <nav
      aria-label="Quick"
      className={cn('shrink-0 border-b bg-sidebar px-3 py-1', className)}
    >
      <div
        role="tablist"
        aria-label={t('Show')}
        className="flex items-center gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeId === null && !samples}
          className={itemClass}
          onClick={() => {
            leaveSamples();
            usePhotoStore.getState().showStart();
          }}
        >
          <HomeIcon />
          {t('Start')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeId === null && samples}
          className={itemClass}
          onClick={showSamples}
        >
          <LayoutGridIcon />
          {t('Samples')}
        </button>
        {last ? (
          <button
            type="button"
            role="tab"
            aria-selected={activeId !== null}
            className={itemClass}
            onClick={() => usePhotoStore.getState().openPhoto(last)}
          >
            <ImagesIcon />
            {open.length === 1
              ? t('Your photo')
              : t('Your photos ({count})', { count: open.length })}
          </button>
        ) : null}
      </div>
    </nav>
  );
}
