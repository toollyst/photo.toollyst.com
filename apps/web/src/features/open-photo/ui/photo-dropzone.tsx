'use client';

import { UploadIcon } from 'lucide-react';
import { useState } from 'react';

import { cn } from '@/src/shared/lib/utils';
import { Button } from '@/src/shared/ui/shadcn/button';
import { Kbd } from '@/src/shared/ui/shadcn/kbd';

import { openPhotoFiles, openPhotosFromPicker } from '../model/open-photos';
import { hasFiles } from './file-drop-area';

/** The large drop target on tool pages. Paste works anywhere in the app. */
export function PhotoDropzone({ className }: { className?: string }) {
  const [over, setOver] = useState(false);

  return (
    <section
      aria-label="Open a photo"
      data-tour="open-photo"
      onDragOver={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        // preventDefault tells the surrounding drop area the files are handled.
        event.preventDefault();
        setOver(false);
        void openPhotoFiles(event.dataTransfer.files);
      }}
      className={cn(
        'grid justify-items-center gap-3 rounded-3xl border-[1.5px] border-dashed border-brand/40 bg-brand/5 px-6 py-10 text-center transition-colors',
        over && 'border-brand bg-brand/10',
        className,
      )}
    >
      <span className="grid size-11 place-items-center rounded-2xl border bg-background text-brand">
        <UploadIcon className="size-5" />
      </span>
      <p className="text-base font-semibold">Drop a photo here</p>
      <p className="text-sm text-muted-foreground">
        or paste it with <Kbd>⌘V</Kbd> · JPEG, PNG, WebP, HEIC
      </p>
      <Button onClick={() => void openPhotosFromPicker()}>Choose photo</Button>
    </section>
  );
}
