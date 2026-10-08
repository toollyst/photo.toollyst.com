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

import { hostWords } from '../../../shared/host';
import { useT } from '../../../shared/i18n';

import { pickWorkPhoto, usePickAgainStore } from '../model/open-work';

/**
 * Asks the person to pick a work's photo again, when the device can't find
 * it by itself: it moved, or this device keeps only the settings (a pasted
 * picture, a browser without file handles). Drawn once, wherever Home is.
 */
export function PickAgainDialog() {
  const t = useT();
  const work = usePickAgainStore((s) => s.work);
  const [busy, setBusy] = useState(false);
  const close = () => usePickAgainStore.setState({ work: null });
  const name = work?.name ?? '';

  return (
    <Dialog open={work !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('Pick the photo again')}</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">
            {work?.reason === 'missing'
              ? t(
                  '{name} isn’t where it was. Pick it again, and your layers go back on it.',
                  { name },
                )
              : t(
                  '{device} keeps your layers, never a copy of your photo. Pick {name} again, and your layers go back on it.',
                  { name, device: t(hostWords().device) },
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
                await pickWorkPhoto(work.id);
              } finally {
                setBusy(false);
              }
            }}
          >
            {t('Pick the photo')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
