'use client';

import { Image } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { useState } from 'react';

import { compareImages, type Sample } from '../../../entities/sample';

/**
 * Several photos side by side as a hand of cards (the design canvas, 930 on
 * a phone): each card one photo of the sample's first and finished sheets,
 * fanned out, and a switch between before and after. Both sheets stay in
 * the cards, so switching never blanks.
 */
export function SheetHand({
  sample,
  className,
}: {
  sample: Sample;
  className?: string;
}) {
  const t = useT();
  const [after, setAfter] = useState(true);
  const sheets = compareImages(sample, true);
  // The sheet holds its photos side by side, each square.
  const count = Math.max(1, Math.round(sample.width / sample.height));
  const fan = (place: number) => (count > 1 ? place / (count - 1) : 0.5);
  return (
    <div className={cn('grid gap-7', className)}>
      <div className="relative h-[250px]">
        {Array.from({ length: count }, (_, place) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: the photos are fixed
            key={place}
            className="absolute aspect-square w-[56%] overflow-hidden rounded-2xl border-4 border-pop-ink bg-pop-white shadow-[6px_6px_0_var(--pop-ink)]"
            style={{
              left: `${fan(place) * 44}%`,
              top: `${place % 2 ? 0 : 9 + place}%`,
              rotate: `${-9 + fan(place) * 18}deg`,
            }}
          >
            {/* The whole sheet, moved along so this card shows its photo. */}
            <div
              className="absolute inset-y-0"
              style={{ width: `${count * 100}%`, left: `${-place * 100}%` }}
            >
              {(['before', 'after'] as const).map((side) => {
                const on = (side === 'after') === after;
                return (
                  <Image
                    key={side}
                    src={sheets[side]}
                    alt={
                      on
                        ? t('{title}, photo {n} of {count}, {side}', {
                            title: t(sample.title),
                            n: place + 1,
                            count,
                            side: side === 'after' ? t('After') : t('Before'),
                          })
                        : ''
                    }
                    fill
                    unoptimized
                    className={cn(
                      'object-cover',
                      on ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <fieldset
        aria-label={t('Before and after')}
        className="m-0 inline-flex min-w-0 justify-self-center rounded-full border-3 border-pop-ink bg-pop-white p-1 shadow-pop-sm"
      >
        {([false, true] as const).map((side) => (
          <button
            key={String(side)}
            type="button"
            aria-pressed={after === side}
            onClick={() => setAfter(side)}
            className={cn(
              'h-[42px] cursor-pointer rounded-full px-5 text-[15px] font-semibold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-pop-violet/50',
              after === side
                ? 'bg-pop-violet text-pop-white'
                : 'bg-transparent text-pop-ink',
            )}
          >
            {side ? t('After') : t('Before')}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
