'use client';

import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { type ReactNode, useId } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { useWorksStore } from '../../../entities/work';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { closePut, type PutAsk, usePutAsk } from '../model/ask';
import type { Look } from '../model/looks';
import { LookCell } from './look-cell';

/** How many photos are shown with what is put on them. */
const SHOWN = 6;

/** Up to `SHOWN` of the photos, from all along them. */
export function spread(ids: readonly string[]): string[] {
  if (ids.length <= SHOWN) return [...ids];
  return Array.from(
    { length: SHOWN },
    (_, n) => ids[Math.round((n * (ids.length - 1)) / (SHOWN - 1))],
  );
}

function useName(id: string) {
  const open = usePhotoStore((s) => s.photos[id]?.name);
  const kept = useWorksStore(
    (s) => s.works?.find((work) => work.id === id)?.name,
  );
  return open ?? kept ?? '';
}

function Cell(props: Omit<Parameters<typeof LookCell>[0], 'name'>) {
  return <LookCell {...props} name={useName(props.id)} />;
}

/** A part of what is asked, under its name. */
export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3
        id={id}
        className="m-0 text-xs font-medium whitespace-nowrap text-muted-foreground"
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

/** The dialog while `what` is asked for. */
export function PutDialog<What extends PutAsk['what']>({
  what,
  children,
}: {
  what: What;
  children: (ask: Extract<PutAsk, { what: What }>) => ReactNode;
}) {
  const ask = usePutAsk((s) => s.ask);
  const mine = ask?.what === what;
  return (
    <Dialog
      open={mine}
      onOpenChange={(open) => {
        if (!open) closePut();
      }}
    >
      <DialogContent
        className={cn(
          'flex flex-col gap-0 overflow-hidden rounded-3xl p-0 font-studio max-sm:h-dvh max-sm:max-w-full max-sm:rounded-none',
          // With no photos beside it, only as large as what is asked.
          ask?.ids.length
            ? 'h-[min(88dvh,820px)] sm:max-w-[min(1120px,calc(100%-3rem))]'
            : 'max-h-[min(88dvh,820px)] sm:max-w-md',
        )}
      >
        {mine ? children(ask as Extract<PutAsk, { what: What }>) : null}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The photos as they will be beside what is asked, and what does it under
 * them. On a phone the photos are a row on top, which goes along under a
 * thumb.
 */
export function PutScreen({
  title,
  shown,
  count,
  looks,
  empty,
  children,
  submit,
}: {
  title: string;
  shown: readonly string[];
  /** Of how many photos those shown are. */
  count: number;
  looks: ReadonlyMap<string, Look>;
  /** What stands there with no photo to show. */
  empty?: string;
  children: ReactNode;
  /** What puts it on them; none where there is no photo. */
  submit: { label: string; run: (() => void) | null } | null;
}) {
  const t = useT();
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        submit?.run?.();
      }}
    >
      <div className="flex min-w-0 flex-col gap-1 px-5 pt-5 pr-14 pb-3">
        <DialogTitle className="text-(length:--text-title) font-medium whitespace-nowrap">
          {title}
        </DialogTitle>
        <DialogDescription className="m-0 text-xs [overflow-wrap:anywhere]">
          {!count
            ? empty
            : shown.length < count
              ? t(
                  '{shown} of the {count} photos, as they will be. Hold one to see it before.',
                  { shown: shown.length, count },
                )
              : t('The photos as they will be. Hold one to see it before.')}
        </DialogDescription>
      </div>
      <div className="flex min-h-0 flex-1 max-sm:flex-col">
        {count ? (
          <div
            className={cn(
              'grid min-h-0 min-w-0 flex-1 gap-2 px-5 pb-5',
              shown.length > 4
                ? 'grid-cols-3 grid-rows-2'
                : shown.length > 2
                  ? 'grid-cols-2 grid-rows-2'
                  : shown.length === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-1',
              'max-sm:flex max-sm:h-[34dvh] max-sm:flex-none max-sm:snap-x max-sm:overflow-x-auto max-sm:pb-3 max-sm:scrollbar-none',
            )}
          >
            {shown.map((each) => (
              <Cell
                key={each}
                id={each}
                look={looks.get(each)}
                className={
                  shown.length > 1
                    ? 'max-sm:w-[78%] max-sm:shrink-0 max-sm:snap-center'
                    : 'max-sm:w-full'
                }
              />
            ))}
          </div>
        ) : null}
        <div
          className={cn(
            'flex scrollbar-thin flex-col gap-5 overflow-y-auto border-border p-5 scrollbar-thumb-border scrollbar-track-transparent max-sm:min-h-0 max-sm:w-full max-sm:flex-1 max-sm:border-t max-sm:border-l-0 max-sm:py-4',
            count ? 'w-76 shrink-0 border-l' : 'min-w-0 flex-1 border-t',
          )}
        >
          {children}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-3.5">
        <Button
          type="button"
          variant={submit ? 'ghost' : 'default'}
          onClick={closePut}
          className="pointer-coarse:h-11"
        >
          {submit ? t('Cancel') : t('Done')}
        </Button>
        {submit ? (
          <Button
            type="submit"
            disabled={!submit.run}
            className="tabular-nums pointer-coarse:h-11"
          >
            {submit.label}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
