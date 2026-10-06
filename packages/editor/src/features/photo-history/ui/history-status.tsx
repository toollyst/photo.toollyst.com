'use client';

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import {
  CloudOffIcon,
  DatabaseIcon,
  LoaderCircleIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { deviceTitle, hostWords } from '../../../shared/host';
import { useT } from '../../../shared/i18n';
import { formatBytes } from '../../../shared/lib/format';
import { cn } from '../../../shared/lib/utils';

import { isHistoryBusy, useHistoryStore } from '../model/store';
import { retrySave } from '../model/sync';

/**
 * Status bar entry, the one place that shows whether photos are kept and
 * saved. Opens the on/off dialog, or retries after a failed save.
 */
export function HistoryStatus({ className }: { className?: string }) {
  const t = useT();
  const { availability, mode, progress, saveState, usage, openDialog } =
    useHistoryStore();
  const busy = isHistoryBusy(mode);
  const failed = mode === 'on' && saveState === 'error';
  // Not native `disabled`, so the tooltip still explains why.
  const inactive = busy || availability !== 'available';

  const device = t(hostWords().device);
  const window = t(hostWords().window);
  const details =
    availability === 'unavailable'
      ? t(
          '{device} can’t store files for websites, which happens in private windows and some older browsers. Photos stay in memory until you close {window}.',
          { device: t(deviceTitle()), window },
        )
      : busy
        ? t('You can change this again once it finishes.')
        : failed
          ? t(
              'The latest changes couldn’t be saved. {device} may be out of space. Select to try again.',
              { device: t(deviceTitle()) },
            )
          : mode === 'on'
            ? usage
              ? t(
                  'Photos and their steps are saved in {device} only · {size} used. Nothing is uploaded. Select to turn off.',
                  { device, size: formatBytes(usage) },
                )
              : t(
                  'Photos and their steps are saved in {device} only. Nothing is uploaded. Select to turn off.',
                  { device },
                )
            : t(
                'Photos and their layers stay in memory and disappear when you close {window}. Select to keep them in {device}. Nothing is uploaded.',
                { window, device },
              );

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-disabled={inactive}
            onClick={() => {
              if (inactive) return;
              if (failed) retrySave();
              else openDialog(mode === 'on' ? 'disable' : 'enable');
            }}
            className={cn(
              'history-tone inline-flex h-5.5 items-center rounded-md px-2 whitespace-nowrap hover:bg-muted aria-disabled:cursor-default aria-disabled:hover:bg-transparent',
              busy && 'history-busy',
              failed && 'history-error',
              className,
            )}
          />
        }
      >
        {busy ? (
          <span className="inline-flex items-center gap-1.5">
            <LoaderCircleIcon className="size-3.5 animate-spin" />
            {mode === 'enabling'
              ? t('Saving {done}/{total}', progress)
              : t('Deleting {done}/{total}', progress)}
          </span>
        ) : (
          // Every state renders; CSS shows the one matching <html data-history>.
          <>
            <span className="history-when-on inline-flex items-center gap-1.5">
              {failed ? (
                <TriangleAlertIcon className="size-3.5" />
              ) : (
                <DatabaseIcon className="size-3.5" />
              )}
              {t('History on ·')}
              {/* Sized for the longest word, so the bar never shifts. */}
              <span className="inline-grid before:invisible before:col-start-1 before:row-start-1 before:content-['Couldn’t_save'] after:invisible after:col-start-1 after:row-start-1 after:content-['Saving…'] *:col-start-1 *:row-start-1">
                <span>
                  {saveState === 'saving'
                    ? t('Saving…')
                    : failed
                      ? t('Couldn’t save')
                      : t('Saved')}
                </span>
              </span>
            </span>
            <span className="history-when-off inline-flex items-center gap-1.5">
              <CloudOffIcon className="size-3.5" />
              {t('History off · memory only')}
            </span>
            <span className="history-when-unavailable inline-flex items-center gap-1.5">
              <TriangleAlertIcon className="size-3.5" />
              {t('History unavailable')}
            </span>
          </>
        )}
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="max-w-72">
        {details}
      </TooltipContent>
    </Tooltip>
  );
}
