'use client';

import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { toast } from '@photo/ui/components/toast';
import { useState } from 'react';

import { deviceTitle } from '../../../shared/host';
import { translate, useT } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';

import {
  findWaitingFile,
  openWork,
  pickWorkPhoto,
  skipWaitingFile,
  usePickAgainStore,
} from '../model/open-work';

/**
 * Asks the person to pick a work's photo again, when the device can't find
 * it by itself: it moved, or this device keeps only the settings (a pasted
 * picture, a browser without file handles). When the browser only wants to
 * be allowed to read it again (a work opened by its address), asks for
 * that: the click lets the browser ask. Drawn once, wherever Home is.
 */
export function PickAgainDialog() {
  return (
    <>
      <PickPhotoDialog />
      <FindFileDialog />
    </>
  );
}

function PickPhotoDialog() {
  const t = useT();
  const work = usePickAgainStore((s) => s.work);
  const [busy, setBusy] = useState(false);
  const close = () => usePickAgainStore.setState({ work: null });
  const name = work?.name ?? '';
  const allow = work?.reason === 'permission';

  return (
    <Dialog open={work !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {allow ? t('Open the photo again') : t('Pick the photo again')}
          </DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {allow
              ? t('{device} needs your permission to open {name} again.', {
                  name,
                  device: t(deviceTitle()),
                })
              : work?.reason === 'missing'
                ? t(
                    '{name} isn’t where it was. Pick it again, and your layers go back on it.',
                    { name },
                  )
                : t(
                    '{device} keeps your layers, never a copy of your photo. Pick {name} again, and your layers go back on it.',
                    { name, device: t(deviceTitle()) },
                  )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            {t('Not now')}
          </Button>
          <Button
            disabled={busy || !work}
            onClick={async () => {
              if (!work) return;
              setBusy(true);
              try {
                if (allow) {
                  close();
                  await openWork(work.id);
                } else {
                  await pickWorkPhoto(work.id);
                }
              } finally {
                setBusy(false);
              }
            }}
          >
            {allow ? t('Allow') : t('Pick the photo')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Asks for a file a work's layers read (a picture put on it, the Photoshop
 * file it came from) when it isn't where it was, before the work opens:
 * find it, or open the work without it. One file at a time.
 */
function FindFileDialog() {
  const t = useT();
  const waiting = usePickAgainStore((s) => s.waiting);
  const [busy, setBusy] = useState(false);
  const [asked] = waiting?.missing ?? [];
  const name = asked?.name ?? '';
  const work = waiting?.name ?? '';

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={Boolean(asked)}
      onOpenChange={(open) => !open && !busy && void run(skipWaitingFile)}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="[overflow-wrap:anywhere]">
            {t('Where is {name}?', { name })}
          </DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {t(
              '{work} has it on a layer, and it isn’t where it was. Find it, and it goes back on.',
              { work },
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void run(skipWaitingFile)}
          >
            {t('Open without it')}
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if ((await findWaitingFile()) === false) {
                  toast.add({
                    type: 'warning',
                    title: translate('That isn’t {name}', {
                      name: shortenMiddle(name),
                    }),
                    description: translate(
                      'Pick the file {work} has on a layer.',
                      { work: shortenMiddle(work) },
                    ),
                  });
                }
              })
            }
          >
            {t('Find it')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
