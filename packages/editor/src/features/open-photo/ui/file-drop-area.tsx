'use client';

import { useEffect, useRef, useState } from 'react';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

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
  const t = useT();
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  // A drag can end anywhere: dropped on a child, outside the window, or
  // cancelled with Escape. Clear the overlay whenever that happens.
  useEffect(() => {
    const reset = () => {
      depth.current = 0;
      setOver(false);
    };
    const onLeaveWindow = (event: DragEvent) => {
      if (!event.relatedTarget) reset();
    };
    window.addEventListener('drop', reset, true);
    window.addEventListener('dragend', reset, true);
    window.addEventListener('dragleave', onLeaveWindow);
    return () => {
      window.removeEventListener('drop', reset, true);
      window.removeEventListener('dragend', reset, true);
      window.removeEventListener('dragleave', onLeaveWindow);
    };
  }, []);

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
        depth.current = 0;
        setOver(false);
        // A drop zone inside already opened the files.
        if (event.defaultPrevented) return;
        event.preventDefault();
        void openPhotoFiles(event.dataTransfer.files);
      }}
    >
      {children}
      {over ? (
        <div className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-brand bg-brand/10 text-base font-semibold text-brand backdrop-blur-[2px]">
          {t('Drop to open')}
        </div>
      ) : null}
    </section>
  );
}
