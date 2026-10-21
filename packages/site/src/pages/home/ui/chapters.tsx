import { Link } from '@photo/editor/host';
import { type Locale, localePath, type Translate } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { ArrowRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import {
  RequestCard,
  type Sample,
  sampleMeta,
  samplePath,
} from '../../../entities/sample';

/** Chapters rise into place as they scroll in; with less motion they simply are. */
export const CHAPTER_CSS = `
@keyframes site-rise {
  from { opacity: 0; transform: translateY(3rem); }
}
.site-rise {
  animation: site-rise linear both;
  animation-timeline: view();
  animation-range: entry 0% entry 60%;
}
@media (prefers-reduced-motion: reduce) {
  .site-rise { animation: none; }
}
@supports not (animation-timeline: view()) {
  .site-rise { animation: none; }
}
`;

/**
 * A chapter of samples: its name, a big line, a sentence, then what it
 * shows. The samples are the page's whole account of the app.
 */
export function Chapter({
  id,
  name,
  title,
  text,
  children,
}: {
  id: string;
  name: string;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-12 px-4 lg:px-8"
    >
      <div className="site-rise grid max-w-4xl gap-5">
        <span className="font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
          {name}
        </span>
        <h2
          id={id}
          className="text-[clamp(2.5rem,6.4vw,5.25rem)] leading-[0.98] font-light tracking-[-0.045em] text-balance"
        >
          {title}
        </h2>
        <p className="max-w-2xl text-lg text-muted-foreground text-pretty sm:text-xl">
          {text}
        </p>
      </div>
      {children}
    </section>
  );
}

/**
 * What a featured sample was asked for, said before it so its steps read as
 * the way there, and the way to its replay. Without `request` (its replay
 * shows the request itself), only the way to the replay.
 */
export function FeatureCaption({
  t,
  locale,
  sample,
  request = true,
}: {
  t: Translate;
  locale: Locale;
  sample: Sample;
  request?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-end gap-x-8 gap-y-3',
        request ? 'justify-between' : 'justify-end',
      )}
    >
      {request ? (
        <div className="grid max-w-2xl min-w-0 gap-1.5">
          <RequestCard sample={sample} className="text-lg leading-snug" />
          <p className="font-mono text-xs text-muted-foreground">
            {sampleMeta(t, sample)}
          </p>
        </div>
      ) : (
        <p className="mr-auto font-mono text-xs text-muted-foreground">
          {sampleMeta(t, sample)}
        </p>
      )}
      <Link
        href={localePath(locale, samplePath(sample))}
        className="flex h-10 items-center gap-2 rounded-full px-1 text-sm whitespace-nowrap text-muted-foreground underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        {t('Watch every step')}
        <ArrowRightIcon aria-hidden className="size-3.5" />
      </Link>
    </div>
  );
}
