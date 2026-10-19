import { Link } from '@photo/editor/host';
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
import { siteConfig } from '../../../shared/config/site';
import { SiteFooter } from '../../../shared/ui/site-footer';
import { SITE_LINK, SiteHeader } from '../../../shared/ui/site-header';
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
      <SiteHeader t={t}>
        <nav aria-label={t('Where you are')} className="min-w-0">
          <ol className="flex items-center gap-3 text-sm">
            <li>
              <Link
                href={localePath(locale, '/')}
                className={`${SITE_LINK} font-medium text-foreground`}
              >
                {siteConfig.name}
              </Link>
            </li>
            <li className="flex items-center gap-3 max-sm:hidden">
              <span aria-hidden className="text-muted-foreground/60">
                /
              </span>
              <Link
                href={`${localePath(locale, '/')}#samples`}
                className={SITE_LINK}
              >
                {t('Samples')}
              </Link>
            </li>
            <li
              aria-current="page"
              className="flex items-center gap-3 whitespace-nowrap text-muted-foreground max-sm:hidden"
            >
              <span aria-hidden className="text-muted-foreground/60">
                /
              </span>
              {t(sample.title)}
            </li>
          </ol>
        </nav>
      </SiteHeader>

      <main className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-20 px-4 pb-24 lg:px-8">
        <SampleReplay
          sample={sample}
          aside={
            <>
              <h1 className="text-[28px] font-normal tracking-[-0.015em] text-balance">
                {t('{title}, made by Claude', { title: t(sample.title) })}
              </h1>
              <p className="text-muted-foreground">
                {t(
                  'Every step Claude took in Toollyst Photo for Mac, with the tool it called, recorded as it worked. Each one is a layer you can open and change.',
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
                  t={t}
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
