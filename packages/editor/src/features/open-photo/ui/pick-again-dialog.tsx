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
import { useState } from 'react';

import { deviceTitle } from '../../../shared/host';
import { useT } from '../../../shared/i18n';

import { openWork, pickWorkPhoto, usePickAgainStore } from '../model/open-work';

/**
 * Asks the person to pick a work's photo again, when the device can't find
 * it by itself: it moved, or this device keeps only the settings (a pasted
 * picture, a browser without file handles). When the browser only wants to
 * be allowed to read it again (a work opened by its address), asks for
 * that: the click lets the browser ask. Drawn once, wherever Home is.
 */
export function PickAgainDialog() {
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
