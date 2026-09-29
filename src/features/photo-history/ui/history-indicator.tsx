'use client';

import { CloudOffIcon, DatabaseIcon, TriangleAlertIcon } from 'lucide-react';

import { formatBytes } from '@/src/shared/lib/format';
import { cn } from '@/src/shared/lib/utils';
import { Button } from '@/src/shared/ui/shadcn/button';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/src/shared/ui/shadcn/popover';
import { Progress } from '@/src/shared/ui/shadcn/progress';

import { isHistoryBusy, useHistoryStore } from '../model/store';

function ProgressRing({ value }: { value: number }) {
  const circumference = 2 * Math.PI * 9;
  return (
    <svg viewBox="0 0 24 24" className="size-4 -rotate-90" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="9"
        className="fill-none stroke-brand/20"
        strokeWidth="3"
      />
      <circle
        cx="12"
        cy="12"
        r="9"
        className="fill-none stroke-brand transition-[stroke-dashoffset]"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - value)}
      />
    </svg>
  );
}

/** A quiet icon that tells people where their photos are kept. Hover or click for details. */
export function HistoryIndicator() {
  const { availability, mode, progress, usage, openDialog } = useHistoryStore();
  const busy = isHistoryBusy(mode);
  const ratio = progress.total ? progress.done / progress.total : 0;
  const unavailable = availability === 'unavailable';

  const state = unavailable ? 'unavailable' : busy ? 'busy' : mode;
  const label = {
    unavailable: 'History isn’t available in this browser',
    busy: mode === 'enabling' ? 'Saving history' : 'Deleting history',
    on: 'History is on',
    off: 'History is off',
    enabling: '',
    disabling: '',
  }[state];

  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        aria-label={label}
        className={cn(
          'relative inline-grid size-7 place-items-center rounded-full outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40',
          state === 'on' && 'text-success',
          state === 'off' && 'text-muted-foreground',
          state === 'unavailable' && 'text-warning',
        )}
      >
        {state === 'busy' ? (
          <ProgressRing value={ratio} />
        ) : state === 'on' ? (
          <DatabaseIcon className="size-4" />
        ) : state === 'unavailable' ? (
          <TriangleAlertIcon className="size-4" />
        ) : (
          <CloudOffIcon className="size-4" />
        )}
        {state === 'on' ? (
          <span className="absolute top-1 right-1 size-1.5 rounded-full bg-success ring-2 ring-sidebar" />
        ) : null}
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" className="w-72 gap-3 p-4">
        <PopoverHeader>
          <PopoverTitle>{label}</PopoverTitle>
          <PopoverDescription>
            {state === 'unavailable'
              ? 'This browser can’t store files for websites, which happens in private windows and some older browsers. Your photos still work, but they’re kept in memory until you close this tab.'
              : state === 'on'
                ? `Photos and their steps are saved in this browser only (OPFS)${usage ? ` · ${formatBytes(usage)} used` : ''}. Nothing is uploaded.`
                : state === 'busy'
                  ? `${progress.done} of ${progress.total} photos. You can change this again once it finishes.`
                  : 'Photos and their steps stay in memory and disappear when you close this tab. Turn history on to keep them in this browser. Nothing is uploaded.'}
          </PopoverDescription>
        </PopoverHeader>
        {state === 'busy' ? <Progress value={ratio * 100} /> : null}
        {state === 'on' ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => openDialog('disable')}
          >
            Turn off and delete…
          </Button>
        ) : null}
        {state === 'off' && availability === 'available' ? (
          <Button size="sm" onClick={() => openDialog('enable')}>
            Turn on history…
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
