'use client';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@photo/ui/components/alert-dialog';
import { Button } from '@photo/ui/components/button';
import { Progress } from '@photo/ui/components/progress';
import {
  CloudOffIcon,
  DatabaseIcon,
  ShieldCheckIcon,
  Trash2Icon,
} from 'lucide-react';
import { usePhotoStore } from '../../../entities/photo';
import { hostWords } from '../../../shared/host';

import { isHistoryBusy, useHistoryStore } from '../model/store';
import { disableHistory, enableHistory } from '../model/sync';

const facts = () => {
  const { history } = hostWords();
  return [
    {
      icon: ShieldCheckIcon,
      text: 'Nothing is uploaded. Your photos stay on this device.',
    },
    { icon: DatabaseIcon, text: history.storage },
    { icon: CloudOffIcon, text: history.notSynced },
    { icon: Trash2Icon, text: history.removedBy },
  ];
};

/** Confirms turning history on or off, then shows progress until it finishes. */
export function HistoryDialog() {
  const { dialog, lastDialog, mode, progress, closeDialog } = useHistoryStore();
  const photoCount = usePhotoStore((s) => s.order.length);
  const busy = isHistoryBusy(mode);
  const open = dialog !== null || busy;
  const enabling = (dialog ?? lastDialog) === 'enable';
  const { device } = hostWords();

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
                ? `Saving to ${device}`
                : `Deleting from ${device}`
              : enabling
                ? `Keep history in ${device}?`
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
                {facts().map(({ icon: Icon, text }) => (
                  <li key={text} className="flex gap-2.5">
                    <Icon className="mt-0.5 size-4 shrink-0 text-brand" />
                    {text}
                  </li>
                ))}
              </ul>
            ) : (
              `Saved photos and their steps are deleted from ${device}. The ${photoCount === 1 ? 'photo' : `${photoCount} photos`} you have open stay until you close ${hostWords().window}.`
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
