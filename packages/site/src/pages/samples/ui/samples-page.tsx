import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';

import { SAMPLES } from '../../../entities/sample';
import { Download } from '../../../shared/ui/download';
import { POP_BUTTON, Say } from '../../../shared/ui/pop';
import { SiteFooter } from '../../../shared/ui/site-footer';
import { SiteHeader } from '../../../shared/ui/site-header';
import { SampleGallery } from '../../../widgets/sample-gallery';

import { FIRST_SAMPLE, SAMPLES_PATH } from '../model/content';

/**
 * Every sample (the design canvas, 940): one big to replay and the rest to
 * pick from, then the app to get.
 */
export function SamplesPage({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const t = translatorFor(locale);
  return (
    // `data-page-text`: the page's titles wrap like its sentences.
    <div
      data-page-text
      className="flex w-full flex-1 flex-col overflow-x-clip bg-pop-paper font-studio text-[17px] leading-normal text-pop-text"
    >
      <div className="bg-pop-field-lemon text-pop-on-field">
        <SiteHeader locale={locale} current="samples" />
      </div>

      <main className="grid grid-cols-1">
        <SampleGallery samples={SAMPLES} locale={locale} first={FIRST_SAMPLE} />

        <section
          aria-labelledby="samples-end"
          className="pop-violet-field border-y-3 border-pop-ink text-pop-white"
        >
          <div className="mx-auto grid w-full max-w-[1240px] justify-items-center gap-6 px-8 py-[88px] text-center max-lg:py-[72px] max-sm:px-4 max-sm:py-14">
            <h2
              id="samples-end"
              className="pop-display m-0 grid justify-items-center gap-[0.18em] text-[46px] sm:text-[66px] lg:text-[clamp(48px,6.4vw,84px)]"
            >
              <span>{t('Just')}</span>{' '}
              <Say className="-rotate-3 bg-pop-lemon text-pop-ink">
                {t('say it.')}
              </Say>
            </h2>
            <p className="m-0 max-w-[560px] text-lg text-pop-on-violet-soft text-pretty max-sm:text-base">
              {t(
                'Ask an AI in the app, and it builds the same layers you would. The app is almost ready for Mac and Windows.',
              )}
            </p>
            <Download
              t={t}
              size="lg"
              className={cn(
                POP_BUTTON,
                'bg-pop-lemon text-pop-ink shadow-pop-md disabled:opacity-100 max-sm:w-full',
              )}
            />
          </div>
        </section>
      </main>

      <SiteFooter locale={locale} path={SAMPLES_PATH} />
    </div>
  );
}
