import { Image, Link } from '@photo/editor/host';
import type { Translate } from '@photo/editor/i18n';
import { PlayIcon } from 'lucide-react';

import { checksOf, finalImage } from '../lib/sample';
import type { Sample } from '../model/types';

/** How long it was: the steps, and the checks among them. */
export function sampleMeta(t: Translate, sample: Sample): string {
  const steps = sample.steps.length;
  const checks = checksOf(sample);
  if (checks === 0) return t('{steps} steps', { steps });
  return checks === 1
    ? t('{steps} steps · 1 check', { steps })
    : t('{steps} steps · {checks} checks', { steps, checks });
}

/**
 * A finished sample: its picture in its own shape (so a column of them
 * keeps its place as they load), what was asked, and how long it took.
 */
export function SampleCard({
  t,
  sample,
  href,
}: {
  t: Translate;
  sample: Sample;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="group grid min-w-0 grid-cols-1 gap-3 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <span
        className="relative block overflow-hidden rounded-2xl bg-muted"
        style={{ aspectRatio: `${sample.width} / ${sample.height}` }}
      >
        <Image
          src={finalImage(sample)}
          alt={t(sample.title)}
          fill
          unoptimized
          className="object-cover"
        />
        <span className="absolute top-3 right-3 flex h-7 items-center gap-1.5 rounded-full bg-background/80 px-2.5 text-xs whitespace-nowrap opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none">
          <PlayIcon aria-hidden className="size-3 fill-current" />
          {t('Watch')}
        </span>
      </span>
      <span className="grid min-w-0 grid-cols-1 gap-1 px-0.5">
        <span className="text-sm [overflow-wrap:anywhere]">
          {t('“{request}”', { request: t(sample.request) })}
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {sampleMeta(t, sample)}
        </span>
      </span>
    </Link>
  );
}
