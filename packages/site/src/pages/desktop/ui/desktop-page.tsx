import { Link } from '@photo/editor/host';
import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  type Translate,
  translatorFor,
} from '@photo/editor/i18n';
import { Button, buttonVariants } from '@photo/ui/components/button';
import {
  CheckIcon,
  FolderOpenIcon,
  LaptopIcon,
  LayersIcon,
  MinusIcon,
  PlugZapIcon,
  ShieldCheckIcon,
  SquareArrowOutUpRightIcon,
} from 'lucide-react';

import { siteConfig } from '../../../shared/config/site';
import { DESKTOP_PATH } from '../../../shared/lib/seo';
import { FaqList } from '../../../shared/ui/faq-list';
import { JsonLd } from '../../../shared/ui/json-ld';
import { LocaleLinks } from '../../../shared/ui/locale-links';
import { StepList } from '../../../shared/ui/step-list';

import {
  desktopAgentSteps,
  desktopCompare,
  desktopFaq,
  desktopFeatures,
  desktopJsonLd,
} from '../model/content';

const ICONS = {
  pro: LayersIcon,
  agents: PlugZapIcon,
  finder: FolderOpenIcon,
  'no-ads': ShieldCheckIcon,
} as const;

/** The download, or that it is coming when there is no release yet. */
function Download({ locale, t }: { locale: Locale; t: Translate }) {
  const url = siteConfig.desktopDownload.mac;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {url ? (
        <a href={url} className={buttonVariants()}>
          <LaptopIcon data-icon="inline-start" />
          {t('Download for Mac')}
        </a>
      ) : (
        <Button disabled>
          <LaptopIcon data-icon="inline-start" />
          {t('Coming soon for Mac')}
        </Button>
      )}
      <Link
        href={localePath(locale, '/')}
        className="inline-flex items-center gap-1 rounded-sm text-sm whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        {t('Edit in your browser now')}
        <SquareArrowOutUpRightIcon className="size-3.5" />
      </Link>
    </div>
  );
}

/** The words under Home on /desktop: what the Mac app adds, and where to get it. */
export function DesktopPage({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const t = translatorFor(locale);
  return (
    <article className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8 px-4 py-8 lg:px-8 lg:py-12">
      <header className="grid grid-cols-1 gap-3">
        <h1 className="font-heading text-3xl font-bold tracking-tight text-balance lg:text-4xl">
          {t('Free photo editor app for Mac')}
        </h1>
        <p className="max-w-prose text-base text-muted-foreground">
          {t(
            'Toollyst Photo for Mac is the full editor, with Photoshop-like layers and masks, and Claude editing your photos with you. It is free and has no ads.',
          )}
        </p>
        <Download locale={locale} t={t} />
      </header>

      <section aria-labelledby="desktop-adds" className="grid gap-3">
        <h2 id="desktop-adds" className="font-heading text-lg font-semibold">
          {t('What the app adds')}
        </h2>
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))] gap-3">
          {desktopFeatures(t).map((feature) => {
            const Icon = ICONS[feature.id];
            return (
              <li
                key={feature.id}
                className="grid min-w-0 grid-cols-1 gap-1.5 rounded-2xl border p-4"
              >
                <h3 className="flex items-center gap-2 text-sm font-semibold whitespace-nowrap">
                  <Icon className="size-4 shrink-0 text-brand" />
                  {feature.title}
                </h3>
                <p className="text-sm text-muted-foreground">{feature.text}</p>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="desktop-compare" className="grid gap-3">
        <h2 id="desktop-compare" className="font-heading text-lg font-semibold">
          {t('Browser or app')}
        </h2>
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">{t('Feature')}</span>
              </th>
              <th scope="col" className="w-20 py-2 text-center font-medium">
                {t('Browser')}
              </th>
              <th scope="col" className="w-20 py-2 text-center font-medium">
                {t('Mac app')}
              </th>
            </tr>
          </thead>
          <tbody>
            {desktopCompare(t).map(([feature, browser, desktop]) => (
              <tr key={feature} className="border-b">
                <th
                  scope="row"
                  className="py-2 pr-3 text-left font-normal [overflow-wrap:anywhere]"
                >
                  {feature}
                </th>
                {[browser, desktop].map((has, index) => (
                  <td
                    // biome-ignore lint/suspicious/noArrayIndexKey: two fixed columns.
                    key={index}
                    className="py-2 text-center"
                  >
                    {has ? (
                      <CheckIcon
                        aria-label={t('Yes')}
                        className="mx-auto size-4 text-success"
                      />
                    ) : (
                      <MinusIcon
                        aria-label={t('No')}
                        className="mx-auto size-4 text-muted-foreground"
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section
        id="agents"
        aria-labelledby="desktop-agents"
        className="grid gap-3"
      >
        <h2 id="desktop-agents" className="font-heading text-lg font-semibold">
          {t('Connect Claude')}
        </h2>
        <StepList steps={desktopAgentSteps(t)} />
      </section>

      <section aria-labelledby="desktop-questions" className="grid gap-3">
        <h2
          id="desktop-questions"
          className="font-heading text-lg font-semibold"
        >
          {t('Questions')}
        </h2>
        <FaqList items={desktopFaq(t)} />
      </section>

      <LocaleLinks locale={locale} path={DESKTOP_PATH} />

      <JsonLd data={desktopJsonLd(locale)} />
    </article>
  );
}
