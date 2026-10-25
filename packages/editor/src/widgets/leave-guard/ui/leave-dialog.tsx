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

import { usePhotoStore } from '../../../entities/photo';
import { turnRecent, worksWritten } from '../../../features/works';
import { deviceTitle, hostWords } from '../../../shared/host';
import { msg, useT } from '../../../shared/i18n';
import { requestExport } from '../../../shared/lib/export-request';
import { answerLeave, useLeaveQuestion } from '../model/ask';
import type { LeaveRisk } from '../model/risks';

/**
 * What closing the app's window would lose, by risk: a title, and one
 * sentence on why and what helps ({name} is the photo's).
 */
const CLOSING: Record<LeaveRisk, { title: string; why: string }> = {
  'not-kept': {
    title: msg('Recent is off'),
    why: msg(
      'Your edits to {name} go when the app closes. Export it, or turn Recent on to keep it here.',
    ),
  },
  'save-failed': {
    title: msg('Your latest edits aren’t saved'),
    why: msg(
      'Recent has {name} as it was before them. Export it to keep what you did.',
    ),
  },
  saving: {
    title: msg('Your edits are still being saved'),
    why: msg(
      'Recent hasn’t written all of {name} yet. Closing now loses what isn’t written.',
    ),
  },
  'pick-again': {
    title: msg('The app can’t find this photo again'),
    why: msg(
      'Recent keeps your edits to {name}, but you’ll pick the photo again to open it. Export it to keep it as it is.',
    ),
  },
  proposal: {
    title: msg('The AI’s changes are waiting'),
    why: msg(
      'What the AI proposed for {name} goes when the app closes. Accept or discard it first.',
    ),
  },
  busy: {
    title: msg('An export is still running'),
    why: msg('Closing now stops it, and what it made so far goes.'),
  },
};

/**
 * Asks before going Home from a photo, or before the app closes its
 * window or quits, when that would lose something (the leave guard): why,
 * in one sentence, and what helps. Export… shows the photo's Export and
 * stays; Turn on Recent keeps the photo and goes on.
 */
export function LeaveDialog() {
  const t = useT();
  const asking = useLeaveQuestion((s) => s.asking);
  const name = usePhotoStore((s) =>
    asking?.photoId ? s.photos[asking.photoId]?.name : undefined,
  );
  const notKept = asking?.risk === 'not-kept';
  const closing = asking?.closing ? CLOSING[asking.risk] : null;

  return (
    <AlertDialog
      open={asking !== null}
      onOpenChange={(open) => !open && answerLeave(false)}
    >
      <AlertDialogContent className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {closing
              ? t(closing.title)
              : notKept
                ? t('Recent is off')
                : t('Your latest edits aren’t saved')}
          </AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            {closing
              ? [
                  asking?.closing === 'restart'
                    ? t(
                        '{device} has no GPU the editor can use, so the app starts again to draw on the processor.',
                        { device: t(deviceTitle()) },
                      )
                    : null,
                  t(closing.why, { name: name ?? t('this photo') }),
                  asking?.others === 1
                    ? t('One more photo would lose something too.')
                    : asking?.others
                      ? t('{count} more photos would lose something too.', {
                          count: asking.others,
                        })
                      : null,
                ]
                  .filter(Boolean)
                  .join(' ')
              : notKept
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
            {asking?.closing === 'restart'
              ? t('Restart anyway')
              : asking?.closing === 'quit'
                ? t('Quit anyway')
                : asking?.closing === 'close'
                  ? t('Close anyway')
                  : t('Leave anyway')}
          </Button>
          <AlertDialogCancel>{t('Stay')}</AlertDialogCancel>
          {asking?.photoId && asking.risk !== 'proposal' ? (
            <Button
              variant={notKept ? 'outline' : 'default'}
              onClick={() => {
                const photoId = asking.photoId;
                answerLeave(false);
                if (!photoId) return;
                usePhotoStore.getState().openPhoto(photoId);
                requestExport(photoId);
              }}
            >
              {t('Export…')}
            </Button>
          ) : null}
          {notKept ? (
            <Button
              onClick={() => {
                // Goes on only once the work is kept: else it stays to say
                // so. Closing waits for it to be written too (RT-170).
                const closing = asking?.closing;
                void turnRecent(true).then(async (on) =>
                  answerLeave(on && (!closing || (await worksWritten()))),
                );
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
