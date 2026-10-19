import { Link } from '@photo/editor/host';
import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  translatorFor,
} from '@photo/editor/i18n';
import { ChevronRightIcon, ShieldCheckIcon } from 'lucide-react';

import {
  howToTitle,
  TOOLS_PATH,
  toolPageJsonLd,
  toolPath,
} from '../../../shared/lib/seo';
import { FaqList } from '../../../shared/ui/faq-list';
import { JsonLd } from '../../../shared/ui/json-ld';
import { LocaleLinks } from '../../../shared/ui/locale-links';
import { StepList } from '../../../shared/ui/step-list';
import { ToolDirectory } from '../../../widgets/tool-directory';

import { getToolPage } from '../model/tool-page';
import { ToolDropzone } from './tool-dropzone';

const crumbClass =
  'rounded-sm transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40';

/** The words under Home on /tools/<slug>: the landing page for one task. Rendered into the static HTML. */
export function ToolPage({
  slug,
  locale = DEFAULT_LOCALE,
}: {
  slug: string;
  locale?: Locale;
}) {
  const { tool, content, related } = getToolPage(slug, locale);
  const t = translatorFor(locale);

  return (
    <article className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8 px-4 py-8 lg:px-8 lg:py-12">
      <header className="grid grid-cols-1 gap-3">
        <nav aria-label={t('Breadcrumb')} className="min-w-0">
          <ol className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <li className="shrink-0">
              <Link href={localePath(locale, '/')} className={crumbClass}>
                {t('Home')}
              </Link>
            </li>
            <ChevronRightIcon aria-hidden className="size-3 shrink-0" />
            <li className="shrink-0">
              <Link
                href={localePath(locale, TOOLS_PATH)}
                className={crumbClass}
              >
                {t('Tools')}
              </Link>
            </li>
            <ChevronRightIcon aria-hidden className="size-3 shrink-0" />
            <li
              aria-current="page"
              className="min-w-0 text-foreground [overflow-wrap:anywhere]"
            >
              {t(tool.name)}
            </li>
          </ol>
        </nav>
        <h1 className="font-heading text-3xl font-bold tracking-tight text-balance lg:text-4xl">
          {content.title}
        </h1>
        <p className="max-w-prose text-base text-muted-foreground">
          {content.intro}
        </p>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-success/10 px-3 py-1 text-xs font-semibold text-success">
          <ShieldCheckIcon className="size-3.5" />
          {t('Free · Runs on your device · No uploads')}
        </span>
      </header>

      <ToolDropzone toolId={tool.id} />

      <section aria-labelledby="how-to" className="grid gap-3">
        <h2 id="how-to" className="font-heading text-lg font-semibold">
          {howToTitle(content.title, locale)}
        </h2>
        <StepList steps={content.steps} />
      </section>

      <section aria-labelledby="features" className="grid gap-3">
        <h2 id="features" className="font-heading text-lg font-semibold">
          {t('What you can do')}
        </h2>
        <ul className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          {content.features.map((feature) => (
            <li key={feature} className="flex min-w-0 gap-2">
              <span
                aria-hidden
                className="mt-2 size-1.5 shrink-0 rounded-full bg-brand"
              />
              {feature}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="questions" className="grid gap-3">
        <h2 id="questions" className="font-heading text-lg font-semibold">
          {t('Questions')}
        </h2>
        <FaqList items={content.faq} />
      </section>

      <section aria-labelledby="related" className="grid gap-3">
        <h2 id="related" className="font-heading text-lg font-semibold">
          {t('Related tools')}
        </h2>
        <ToolDirectory tools={related} grouped={false} locale={locale} />
      </section>

      <LocaleLinks locale={locale} path={toolPath(tool)} />

      <JsonLd data={toolPageJsonLd(tool, content, locale)} />
    </article>
  );
}
