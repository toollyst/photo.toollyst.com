'use client';

import { type Photo, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Slider } from '@photo/ui/components/slider';
import { useState } from 'react';

import {
  CARD,
  setScreenInch,
  startInch,
  usePrintSize,
} from '../model/print-size';

/** How far apart a screen's pixels may be: a phone's, a large monitor's. */
const [LEAST, MOST] = [50, 160];

/** The card drawn as large as the slider says: once it is the one in the hand, the screen is known. */
function Measure({ photo }: { photo: Photo }) {
  const t = useT();
  const [inch, setInch] = useState(startInch);
  return (
    <>
      <div className="grid h-[22rem] place-items-center overflow-hidden rounded-lg bg-muted">
        <div
          data-card
          className="rounded-[4%/6%] bg-card shadow-card ring-1 ring-border"
          style={{ width: CARD.width * inch, height: CARD.height * inch }}
        />
      </div>
      <Slider
        aria-label={t('Width of the card')}
        min={LEAST}
        max={MOST}
        step={0.25}
        value={[inch]}
        onValueChange={(next) => setInch(Array.isArray(next) ? next[0] : next)}
      />
      <DialogFooter>
        <Button onClick={() => setScreenInch(photo, inch)}>
          {t('It is as large as the card')}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Asked once for a screen, the first time a photo is to be seen as large as it prints. */
export function PrintSizeDialog({ photo }: { photo: Photo }) {
  const t = useT();
  const asking = usePrintSize((s) => s.asking);
  return (
    <Dialog
      open={asking}
      onOpenChange={(open) => usePrintSize.setState({ asking: open })}
    >
      <DialogContent className="grid-cols-1 gap-5 font-studio sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-(length:--text-headline) font-normal">
            {t('How large is this screen?')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'Hold a bank card against the screen and make the one drawn here as large. It is asked once for each screen.',
            )}
          </DialogDescription>
        </DialogHeader>
        <Measure photo={photo} />
      </DialogContent>
    </Dialog>
  );
}
