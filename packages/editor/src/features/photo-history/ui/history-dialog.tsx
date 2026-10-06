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
import { msg, useT } from '../../../shared/i18n';

import { isHistoryBusy, useHistoryStore } from '../model/store';
import { disableHistory, enableHistory } from '../model/sync';

const facts = () => {
  const { history } = hostWords();
  return [
    {
      icon: ShieldCheckIcon,
      text: msg('Nothing is uploaded. Your photos stay on this device.'),
    },
    { icon: DatabaseIcon, text: history.storage },
    { icon: CloudOffIcon, text: history.notSynced },
    { icon: Trash2Icon, text: history.removedBy },
  ];
};

/** Confirms turning history on or off, then shows progress until it finishes. */
export function HistoryDialog() {
  const t = useT();
  const { dialog, lastDialog, mode, progress, closeDialog } = useHistoryStore();
  const photoCount = usePhotoStore((s) => s.order.length);
  const busy = isHistoryBusy(mode);
  const open = dialog !== null || busy;
  const enabling = (dialog ?? lastDialog) === 'enable';
  const device = t(hostWords().device);
  const window = t(hostWords().window);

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
                ? t('Saving to {device}', { device })
                : t('Deleting from {device}', { device })
              : enabling
                ? t('Keep history in {device}?', { device })
                : t('Turn off history?')}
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
                  {t('{done} of {total} photos', {
                    done: progress.done,
                    total: progress.total,
                  })}
                </span>
              </div>
            ) : enabling ? (
              <ul className="grid grid-cols-1 gap-2 text-left">
                {facts().map(({ icon: Icon, text }) => (
                  <li key={text} className="flex gap-2.5">
                    <Icon className="mt-0.5 size-4 shrink-0 text-brand" />
                    {t(text)}
                  </li>
                ))}
              </ul>
            ) : photoCount === 1 ? (
              t(
                'Saved photos and their steps are deleted from {device}. The photo you have open stay until you close {window}.',
                { device, window },
              )
            ) : (
              t(
                'Saved photos and their steps are deleted from {device}. The {count} photos you have open stay until you close {window}.',
                { device, window, count: photoCount },
              )
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {busy ? null : (
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            {enabling ? (
              <Button onClick={() => void enableHistory()}>
                {t('Turn on history')}
              </Button>
            ) : (
              <Button
                variant="destructive"
                onClick={() => void disableHistory()}
              >
                {t('Delete and turn off')}
              </Button>
            )}
          </AlertDialogFooter>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
