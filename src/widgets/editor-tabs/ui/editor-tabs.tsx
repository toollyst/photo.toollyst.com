'use client';

import { HomeIcon, ImageIcon, XIcon } from 'lucide-react';

import { usePhotoStore } from '@/src/entities/photo';
import { OpenPhotoButton } from '@/src/features/open-photo';
import { shortenMiddle } from '@/src/shared/lib/format';
import { cn } from '@/src/shared/lib/utils';

const tabClass =
  'relative flex h-full items-center gap-2 border-r px-3 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground data-[selected=true]:bg-background data-[selected=true]:text-foreground data-[selected=true]:before:absolute data-[selected=true]:before:inset-x-0 data-[selected=true]:before:top-0 data-[selected=true]:before:h-0.5 data-[selected=true]:before:bg-brand';

/** Start plus one tab per open photo. Closing a tab keeps the photo in Photos. */
export function EditorTabs() {
  const tabs = usePhotoStore((s) => s.tabs);
  const photos = usePhotoStore((s) => s.photos);
  const activeId = usePhotoStore((s) => s.activeId);
  const { openPhoto, closeTab, showStart } = usePhotoStore.getState();

  return (
    <div className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b bg-sidebar scrollbar-none">
      <div
        role="tablist"
        aria-label="Open photos"
        className="ws-tabs flex items-stretch"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeId === null}
          data-selected={activeId === null}
          onClick={showStart}
          className={tabClass}
        >
          <HomeIcon className="size-4" />
          Start
        </button>
        {tabs.map((id) => {
          const photo = photos[id];
          if (!photo) return null;
          const selected = activeId === id;
          return (
            <div
              key={id}
              className={cn(tabClass, 'pr-1')}
              data-selected={selected}
            >
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => openPhoto(id)}
                className="flex items-center gap-2 outline-none"
              >
                <ImageIcon className="size-4" />
                <span title={photo.name}>{shortenMiddle(photo.name, 32)}</span>
              </button>
              <button
                type="button"
                aria-label={`Close ${photo.name}`}
                onClick={() => closeTab(id)}
                className="grid size-5 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-3.5" />
              </button>
            </div>
          );
        })}
      </div>
      <OpenPhotoButton className="my-auto ml-1" />
    </div>
  );
}
