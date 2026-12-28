'use client';

import type { ReactNode } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { useWorksStore } from '../../../entities/work';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { SplitDialog, SplitScreen } from '../../../shared/ui/split-dialog';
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
    <SplitDialog
      open={mine}
      onClose={closePut}
      isNarrow={mine && !ask.ids.length}
    >
      {mine ? children(ask as Extract<PutAsk, { what: What }>) : null}
    </SplitDialog>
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
    <SplitScreen
      title={title}
      description={
        !count
          ? empty
          : shown.length < count
            ? t(
                '{shown} of the {count} photos, as they will be. Hold one to see it before.',
                { shown: shown.length, count },
              )
            : t('The photos as they will be. Hold one to see it before.')
      }
      photos={
        count ? (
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
        ) : null
      }
      submit={submit}
      onClose={closePut}
    >
      {children}
    </SplitScreen>
  );
}
