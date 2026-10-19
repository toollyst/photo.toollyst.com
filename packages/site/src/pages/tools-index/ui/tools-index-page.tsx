import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';
import { ShieldCheckIcon } from 'lucide-react';

import { TOOLS_PATH } from '../../../shared/lib/seo';
import { JsonLd } from '../../../shared/ui/json-ld';
import { LocaleLinks } from '../../../shared/ui/locale-links';
import { ToolDirectory } from '../../../widgets/tool-directory';

import { toolsIndexJsonLd } from '../model/content';

/** The words under Home on /tools: every tool, linked to its page. */
export function ToolsIndexPage({
  locale = DEFAULT_LOCALE,
}: {
  locale?: Locale;
}) {
  const t = translatorFor(locale);
  return (
    <article className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8 px-4 py-8 lg:px-8 lg:py-12">
      <header className="grid grid-cols-1 gap-3">
        <h1 className="font-heading text-3xl font-bold tracking-tight text-balance lg:text-4xl">
          {t('Free photo tools')}
        </h1>
        <p className="max-w-prose text-base text-muted-foreground">
          {t(
            'Pick a tool to start, or open a photo and stack several tools in any order.',
          )}
        </p>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-success/10 px-3 py-1 text-xs font-semibold text-success">
          <ShieldCheckIcon className="size-3.5" />
          {t('Runs on your device · No uploads')}
        </span>
      </header>

      <ToolDirectory headingLevel="h2" locale={locale} />

      <LocaleLinks locale={locale} path={TOOLS_PATH} />

      <JsonLd data={toolsIndexJsonLd(locale)} />
    </article>
  );
}
