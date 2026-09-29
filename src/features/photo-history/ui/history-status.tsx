'use client';

import {
  CloudOffIcon,
  DatabaseIcon,
  LoaderCircleIcon,
  TriangleAlertIcon,
} from 'lucide-react';

import { formatBytes } from '@/src/shared/lib/format';
import { cn } from '@/src/shared/lib/utils';

import { isHistoryBusy, useHistoryStore } from '../model/store';

/** Status bar entry. Opens the on/off dialog. */
export function HistoryStatus({ className }: { className?: string }) {
  const { availability, mode, progress, usage, openDialog } = useHistoryStore();
  const busy = isHistoryBusy(mode);

  if (availability === 'unavailable') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 px-2 text-warning',
          className,
        )}
      >
        <TriangleAlertIcon className="size-3.5" />
        History unavailable
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={busy || availability !== 'available'}
      onClick={() => openDialog(mode === 'on' ? 'disable' : 'enable')}
      className={cn(
        'inline-flex h-5.5 items-center gap-1.5 rounded-md px-2 whitespace-nowrap hover:bg-muted hover:text-foreground disabled:hover:bg-transparent',
        mode === 'on' && 'text-success',
        busy && 'text-brand',
        className,
      )}
    >
      {busy ? (
        <>
          <LoaderCircleIcon className="size-3.5 animate-spin" />
          {mode === 'enabling' ? 'Saving' : 'Deleting'} {progress.done}/
          {progress.total}
        </>
      ) : mode === 'on' ? (
        <>
          <DatabaseIcon className="size-3.5" />
          History on{usage ? ` · ${formatBytes(usage)}` : ''}
        </>
      ) : (
        <>
          <CloudOffIcon className="size-3.5" />
          History off · memory only
        </>
      )}
    </button>
  );
}
