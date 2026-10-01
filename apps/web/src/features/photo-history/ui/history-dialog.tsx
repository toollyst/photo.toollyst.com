'use client';

import {
  CloudOffIcon,
  DatabaseIcon,
  ShieldCheckIcon,
  Trash2Icon,
} from 'lucide-react';

import { usePhotoStore } from '@/src/entities/photo';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/src/shared/ui/shadcn/alert-dialog';
import { Button } from '@/src/shared/ui/shadcn/button';
import { Progress } from '@/src/shared/ui/shadcn/progress';

import { isHistoryBusy, useHistoryStore } from '../model/store';
import { disableHistory, enableHistory } from '../model/sync';

const FACTS = [
  {
    icon: ShieldCheckIcon,
    text: 'Nothing is uploaded. Your photos stay on this device.',
  },
  {
    icon: DatabaseIcon,
    text: 'History uses this browser’s private file storage for this site (OPFS).',
  },
  {
    icon: CloudOffIcon,
    text: 'It isn’t synced. Other browsers and devices won’t see it.',
  },
  {
    icon: Trash2Icon,
    text: 'Clearing site data or using a private window removes it.',
  },
];

/** Confirms turning history on or off, then shows progress until it finishes. */
export function HistoryDialog() {
  const { dialog, lastDialog, mode, progress, closeDialog } = useHistoryStore();
  const photoCount = usePhotoStore((s) => s.order.length);
  const busy = isHistoryBusy(mode);
  const open = dialog !== null || busy;
  const enabling = (dialog ?? lastDialog) === 'enable';

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) closeDialog();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {busy
              ? enabling
                ? 'Saving to this browser'
                : 'Deleting from this browser'
              : enabling
                ? 'Keep history in this browser?'
                : 'Turn off history?'}
          </AlertDialogTitle>
          <AlertDialogDescription render={<div />}>
            {busy ? (
              <div className="grid grid-cols-1 gap-3">
                <Progress
                  value={
                    progress.total ? (progress.done / progress.total) * 100 : 0
                  }
                />
                <span className="font-mono text-xs">
                  {progress.done} of {progress.total} photos
                </span>
              </div>
            ) : enabling ? (
              <ul className="grid grid-cols-1 gap-2 text-left">
                {FACTS.map(({ icon: Icon, text }) => (
                  <li key={text} className="flex gap-2.5">
                    <Icon className="mt-0.5 size-4 shrink-0 text-brand" />
                    {text}
                  </li>
                ))}
              </ul>
            ) : (
              `Saved photos and their steps are deleted from this browser. The ${photoCount === 1 ? 'photo' : `${photoCount} photos`} you have open stay until you close this tab.`
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {busy ? null : (
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {enabling ? (
              <Button onClick={() => void enableHistory()}>
                Turn on history
              </Button>
            ) : (
              <Button
                variant="destructive"
                onClick={() => void disableHistory()}
              >
                Delete and turn off
              </Button>
            )}
          </AlertDialogFooter>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
