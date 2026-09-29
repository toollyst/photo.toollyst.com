'use client';

import {
  CloudOffIcon,
  DatabaseIcon,
  LoaderCircleIcon,
  TriangleAlertIcon,
} from 'lucide-react';

import { cn } from '@/src/shared/lib/utils';

import { isHistoryBusy, useHistoryStore } from '../model/store';

/** Status bar entry. Opens the on/off dialog. */
export function HistoryStatus({ className }: { className?: string }) {
  const { availability, mode, progress, saveState, openDialog } =
    useHistoryStore();
  const busy = isHistoryBusy(mode);

  return (
    <button
      type="button"
      disabled={busy || availability !== 'available'}
      onClick={() => openDialog(mode === 'on' ? 'disable' : 'enable')}
      className={cn(
        'history-tone inline-flex h-5.5 items-center rounded-md px-2 whitespace-nowrap hover:bg-muted disabled:hover:bg-transparent',
        busy && 'history-busy',
        className,
      )}
    >
      {busy ? (
        <span className="inline-flex items-center gap-1.5">
          <LoaderCircleIcon className="size-3.5 animate-spin" />
          {mode === 'enabling' ? 'Saving' : 'Deleting'} {progress.done}/
          {progress.total}
        </span>
      ) : (
        // Every state renders; CSS shows the one matching <html data-history>.
        <>
          <span className="history-when-on inline-flex items-center gap-1.5">
            <DatabaseIcon className="size-3.5" />
            History on ·{' '}
            {saveState === 'saving'
              ? 'Saving…'
              : saveState === 'error'
                ? 'Couldn’t save'
                : 'Saved'}
          </span>
          <span className="history-when-off inline-flex items-center gap-1.5">
            <CloudOffIcon className="size-3.5" />
            History off · memory only
          </span>
          <span className="history-when-unavailable inline-flex items-center gap-1.5">
            <TriangleAlertIcon className="size-3.5" />
            History unavailable
          </span>
        </>
      )}
    </button>
  );
}
