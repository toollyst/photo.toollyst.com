'use client';

import { useRef, useState } from 'react';

import { cn } from '@/src/shared/lib/utils';

import { openPhotoFiles } from '../model/open-photos';

export const hasFiles = (event: React.DragEvent) =>
  event.dataTransfer.types.includes('Files');

/** Wraps an area so photos dragged in from the desktop open there. */
export function FileDropArea({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  return (
    <section
      aria-label={label}
      className={cn('relative', className)}
      onDragEnter={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current++;
        setOver(true);
      }}
      onDragOver={(event) => {
        if (hasFiles(event)) event.preventDefault();
      }}
      onDragLeave={(event) => {
        if (!hasFiles(event)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setOver(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        depth.current = 0;
        setOver(false);
        void openPhotoFiles(event.dataTransfer.files);
      }}
    >
      {children}
      {over ? (
        <div className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-brand bg-brand/10 text-base font-semibold text-brand backdrop-blur-[2px]">
          Drop to open
        </div>
      ) : null}
    </section>
  );
}
