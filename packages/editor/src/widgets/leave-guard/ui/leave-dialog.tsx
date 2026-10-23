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

import { turnRecent } from '../../../features/works';
import { hostWords } from '../../../shared/host';
import { useT } from '../../../shared/i18n';
import { requestExport } from '../../../shared/lib/export-request';
import { answerLeave, useLeaveQuestion } from '../model/ask';

/**
 * Asks before going Home from a photo when that would lose something (the
 * leave guard): why, in one sentence, and what helps. Export… opens the
 * screen's Export and stays; Turn on Recent keeps the photo and leaves.
 */
export function LeaveDialog() {
  const t = useT();
  const asking = useLeaveQuestion((s) => s.asking);
  const notKept = asking?.risk === 'not-kept';

  return (
    <AlertDialog
      open={asking !== null}
      onOpenChange={(open) => !open && answerLeave(false)}
    >
      <AlertDialogContent className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {notKept ? t('Recent is off') : t('Your latest edits aren’t saved')}
          </AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            {notKept
              ? t(
                  'Home won’t list this photo, and your edits go when you close {window}. Export it, or turn Recent on to keep it here.',
                  { window: t(hostWords().window) },
                )
              : t(
                  'Recent has this photo as it was before them. Export it to keep what you did.',
                )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            variant="ghost"
            className="sm:mr-auto"
            onClick={() => answerLeave(true)}
          >
            {t('Leave anyway')}
          </Button>
          <AlertDialogCancel>{t('Stay')}</AlertDialogCancel>
          <Button
            variant={notKept ? 'outline' : 'default'}
            onClick={() => {
              const photoId = asking?.photoId;
              answerLeave(false);
              if (photoId) requestExport(photoId);
            }}
          >
            {t('Export…')}
          </Button>
          {notKept ? (
            <Button
              onClick={() => {
                // Leaves only once the work is kept: else it stays to say so.
                void turnRecent(true).then(answerLeave);
              }}
            >
              {t('Turn on Recent')}
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
