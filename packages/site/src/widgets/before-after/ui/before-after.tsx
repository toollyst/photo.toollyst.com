'use client';

import { Image } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { ChevronsLeftRightIcon } from 'lucide-react';
import { useState } from 'react';

import { compareImages, type Sample } from '../../../entities/sample';

/**
 * A sample before and after: the photo as it was opened under the finished
 * one (of several photos, one of them), a handle between them to drag (a slider underneath, so keys and
 * readers move it too).
 */
export function BeforeAfter({
  sample,
  className,
}: {
  sample: Sample;
  className?: string;
}) {
  const t = useT();
  const [split, setSplit] = useState(52);
  const { before, after } = compareImages(sample);
  return (
    <div
      className={cn(
        'relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-muted md:aspect-[16/10]',
        className,
      )}
    >
      <Image
        src={after}
        alt={t('{title}, after', { title: t(sample.title) })}
        fill
        unoptimized
        className="object-cover object-[50%_38%]"
      />
      <div
        className="absolute inset-0"
        style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
      >
        <Image
          src={before}
          alt={t('{title}, before', { title: t(sample.title) })}
          fill
          unoptimized
          className="object-cover object-[50%_38%]"
        />
      </div>
      <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-background/80 px-2.5 py-1 text-xs whitespace-nowrap backdrop-blur">
        {t('Before')}
      </span>
      <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-background/80 px-2.5 py-1 text-xs whitespace-nowrap backdrop-blur">
        {t('After')}
      </span>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-background shadow-[0_0_12px_rgb(0_0_0/35%)]"
        style={{ left: `${split}%` }}
      >
        <span className="absolute top-1/2 left-1/2 grid size-9 -translate-1/2 place-items-center rounded-full bg-background text-foreground shadow-lg">
          <ChevronsLeftRightIcon aria-hidden className="size-4" />
        </span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        onChange={(event) => setSplit(Number(event.target.value))}
        aria-label={t('Before and after')}
        className="absolute inset-0 size-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
