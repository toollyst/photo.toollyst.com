import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  translatorFor,
} from '@photo/editor/i18n';

import {
  SAMPLES,
  type Sample,
  SampleCard,
  sampleMeta,
  samplePath,
} from '../../../entities/sample';
import { SiteFooter } from '../../../shared/ui/site-footer';
import { SiteHeader } from '../../../shared/ui/site-header';
import { SampleReplay } from '../../../widgets/sample-replay';

/** How many other samples follow the replay. */
const MORE = 3;

/**
 * One sample played back (the design canvas, 902): the replay, every step
 * with its tool, and other samples to watch.
 */
export function SamplePage({
  sample,
  locale = DEFAULT_LOCALE,
}: {
  sample: Sample;
  locale?: Locale;
}) {
  const t = translatorFor(locale);
  const at = SAMPLES.indexOf(sample);
  const more = [...SAMPLES.slice(at + 1), ...SAMPLES.slice(0, at)].slice(
    0,
    MORE,
  );
  return (
    <div className="flex w-full flex-1 flex-col">
      <SiteHeader locale={locale} />

      <main className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-20 px-4 pb-24 lg:px-8">
        <SampleReplay
          sample={sample}
          aside={
            <>
              <h1 className="text-[28px] font-normal tracking-[-0.015em] text-balance">
                {t('{title}, made by AI', { title: t(sample.title) })}
              </h1>
              <p className="text-muted-foreground">
                {t(
                  'Every step the AI took in Toollyst Photo, with the tool it called, recorded as it worked. Each one is a layer you can open and change.',
                )}
              </p>
              <p className="font-mono text-xs text-muted-foreground">
                {sampleMeta(t, sample)}
              </p>
            </>
          }
        />

        <section aria-labelledby="sample-more" className="grid gap-5">
          <h2 id="sample-more" className="text-xl font-normal">
            {t('More samples')}
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] items-start gap-5">
            {more.map((other) => (
              <li key={other.id} className="min-w-0">
                <SampleCard
                  sample={other}
                  href={localePath(locale, samplePath(other))}
                />
              </li>
            ))}
          </ul>
        </section>
      </main>

      <SiteFooter locale={locale} path={samplePath(sample)} />
    </div>
  );
}
