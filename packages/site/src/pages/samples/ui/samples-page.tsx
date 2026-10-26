import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';

import { SAMPLES } from '../../../entities/sample';
import { SayItEnd } from '../../../shared/ui/say-it-end';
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
      className="flex w-full flex-1 flex-col bg-pop-paper font-studio text-(length:--pop-type-md) leading-normal text-pop-text"
    >
      <div className="bg-pop-field-lemon text-pop-on-field">
        <SiteHeader locale={locale} current="samples" />
      </div>

      <main className="grid grid-cols-1">
        <SampleGallery samples={SAMPLES} locale={locale} first={FIRST_SAMPLE} />

        <SayItEnd t={t} id="samples-end" />
      </main>

      <SiteFooter locale={locale} path={SAMPLES_PATH} />
    </div>
  );
}
