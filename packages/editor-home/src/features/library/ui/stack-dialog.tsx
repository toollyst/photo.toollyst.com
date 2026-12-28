'use client';

import { autoStack } from '@photo/doc';
import { useStacksStore, useT } from '@photo/editor';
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
import { useMemo, useState } from 'react';

import {
  askStack,
  stackByTime,
  useStackAsk,
  worksOf,
} from '../model/auto-stack';

/** How long apart photos of one stack may be, in seconds. */
const GAPS = [1, 2, 3, 5, 10, 15, 30, 60, 120, 300, 900, 1800, 3600];

/** Stacks photos by when they were taken, with how many stacks that makes before it does. */
export function StackDialog() {
  const ids = useStackAsk((s) => s.ids);
  // What was asked stays as the dialog goes away.
  const [last, setLast] = useState(ids);
  if (ids && ids !== last) setLast(ids);
  return (
    <Dialog
      open={ids !== null}
      onOpenChange={(open) => {
        if (!open) askStack(null);
      }}
    >
      <DialogContent className="font-studio">
        {last ? <ByTime ids={last} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ByTime({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const stacks = useStacksStore((s) => s.stacks);
  const [works] = useState(() => worksOf(ids));
  const [step, setStep] = useState(GAPS.indexOf(5));
  const gap = GAPS[step];
  const { count, photos } = useMemo(() => {
    let id = 0;
    const auto = autoStack(stacks ?? [], works, gap, () => `new-${id++}`);
    const made = auto.stacks.slice(auto.stacks.length - auto.made.length);
    return {
      count: auto.made.length,
      photos: made.reduce((sum, stack) => sum + stack.works.length, 0),
    };
  }, [stacks, works, gap]);
  const words =
    gap < 60
      ? t('{count} s', { count: gap })
      : gap < 3600
        ? t('{count} min', { count: gap / 60 })
        : t('{count} h', { count: gap / 3600 });
  return (
    <form
      className="grid grid-cols-1 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        askStack(null);
        void stackByTime(ids, gap);
      }}
    >
      <DialogHeader>
        <DialogTitle>{t('Stack by time')}</DialogTitle>
        <DialogDescription>
          {t('Photos taken one right after another go in one stack.')}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-3">
        <div className="flex justify-between gap-3 text-(length:--text-ui) whitespace-nowrap">
          <span>{t('At most this long apart')}</span>
          <span className="tabular-nums">{words}</span>
        </div>
        <Slider
          aria-label={t('At most this long apart')}
          min={0}
          max={GAPS.length - 1}
          value={[step]}
          onValueChange={(value) => setStep(Number([value].flat()[0]))}
        />
        <p
          role="status"
          className="m-0 text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]"
        >
          {count
            ? t('Makes {count} stacks of {photos} photos.', { count, photos })
            : t('No photos were taken that close together.')}
        </p>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={!count} className="pointer-coarse:h-11">
          {t('Stack')}
        </Button>
      </DialogFooter>
    </form>
  );
}
