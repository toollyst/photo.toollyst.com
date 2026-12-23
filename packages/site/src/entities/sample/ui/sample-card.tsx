'use client';

import { Image, Link } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { PlayIcon } from 'lucide-react';

import { kindOf } from '../lib/kinds';
import { finalImage } from '../lib/sample';
import type { Sample } from '../model/types';

/**
 * A finished sample, a way to its replay: its picture in its own shape (so
 * a list of them keeps its place as they load) with its kind's colour
 * behind it and how many steps it took, then its name. Under the mouse the
 * shadow grows and a play mark shows.
 */
export function SampleCard({
  sample,
  href,
  className,
}: {
  sample: Sample;
  href: string;
  className?: string;
}) {
  const t = useT();
  const look = kindOf(sample.kind);
  return (
    <Link
      href={href}
      aria-label={t('{title}, {count} steps', {
        title: t(sample.title),
        count: sample.steps.length,
      })}
      className={cn(
        'group block rounded-pop-lg outline-none focus-visible:ring-3 focus-visible:ring-pop-violet/50',
        className,
      )}
    >
      <span
        className={cn(
          'relative block overflow-hidden rounded-pop-lg border-3 border-pop-line bg-pop-white transition-shadow duration-200 motion-reduce:transition-none max-sm:rounded-2xl',
          look.shadow,
          look.hover,
        )}
        style={{ aspectRatio: `${sample.width} / ${sample.height}` }}
      >
        <Image
          src={finalImage(sample)}
          alt=""
          fill
          unoptimized
          className="object-cover"
        />
        <span
          aria-hidden
          className="absolute top-3 left-3 inline-flex h-7 items-center rounded-full border-2 border-pop-line bg-pop-white px-2.5 font-mono text-(length:--pop-type-2xs) tracking-wider whitespace-nowrap text-pop-ink uppercase max-sm:top-2 max-sm:left-2 max-sm:h-6 max-sm:px-2 max-sm:text-(length:--pop-type-3xs)"
        >
          {t('{count} steps', { count: sample.steps.length })}
        </span>
        <span
          aria-hidden
          className="absolute right-3 bottom-3 grid size-13 place-items-center rounded-full border-3 border-pop-line bg-pop-lemon text-pop-ink opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none max-sm:hidden"
        >
          <PlayIcon className="size-4.5 fill-current" />
        </span>
      </span>
      <span className="pop-display block px-1 pt-3.5 text-(length:--pop-type-xl) leading-none tracking-tight [overflow-wrap:anywhere] max-lg:text-xl max-sm:px-0.5 max-sm:pt-2.5 max-sm:text-base">
        {t(sample.title)}
      </span>
    </Link>
  );
}
