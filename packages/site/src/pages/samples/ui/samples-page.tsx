import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';

import { SAMPLES } from '../../../entities/sample';
import { Download } from '../../../shared/ui/download';
import { POP_BUTTON, Say, withPart } from '../../../shared/ui/pop';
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
      className="flex w-full flex-1 flex-col overflow-x-clip bg-pop-paper font-studio text-(length:--pop-type-md) leading-normal text-pop-text"
    >
      <div className="bg-pop-field-lemon text-pop-on-field">
        <SiteHeader locale={locale} current="samples" />
      </div>

      <main className="grid grid-cols-1">
        <SampleGallery samples={SAMPLES} locale={locale} first={FIRST_SAMPLE} />

        <section
          aria-labelledby="samples-end"
          className="pop-violet-field border-y-3 border-pop-line text-pop-white"
        >
          <div className="mx-auto grid w-full max-w-310 justify-items-center gap-6 px-8 py-22 text-center max-lg:py-18 max-sm:px-4 max-sm:py-14">
            <h2
              id="samples-end"
              className="pop-display m-0 grid justify-items-center gap-[0.18em] text-(length:--pop-type-5xl) sm:text-(length:--pop-type-7xl) lg:text-(length:--pop-type-end)"
            >
              {withPart(
                t('Just {say}'),
                'say',
                <Say className="-rotate-3 bg-pop-lemon text-pop-ink">
                  {t('say it.')}
                </Say>,
              )}
            </h2>
            <p className="m-0 max-w-140 text-lg text-pop-on-violet-soft text-pretty max-sm:text-base">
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
