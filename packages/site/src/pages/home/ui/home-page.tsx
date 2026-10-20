import { Image, Link } from '@photo/editor/host';
import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  type Translate,
  translatorFor,
} from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { AiMark, DotOrb } from '@photo/ui-scene';
import {
  CombineIcon,
  FolderOpenIcon,
  LibraryIcon,
  type LucideIcon,
  PlayIcon,
  ScanFaceIcon,
  SparklesIcon,
  StarIcon,
  WandSparklesIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';

import {
  finalImage,
  SAMPLES,
  type Sample,
  SampleCard,
  sampleById,
  samplePath,
  stepImage,
} from '../../../entities/sample';
import { siteConfig } from '../../../shared/config/site';
import { Download } from '../../../shared/ui/download';
import { FaqList } from '../../../shared/ui/faq-list';
import { JsonLd } from '../../../shared/ui/json-ld';
import { SiteFooter } from '../../../shared/ui/site-footer';
import { SITE_LINK, SiteHeader } from '../../../shared/ui/site-header';
import { StepList } from '../../../shared/ui/step-list';
import { AppShowcase } from '../../../widgets/app-showcase';
import { BeforeAfter } from '../../../widgets/before-after';

import {
  capabilities,
  claudeModes,
  FORMATS,
  homeFaq,
  homeJsonLd,
  modelUses,
  pairSteps,
} from '../model/content';
import { HandPanel, SayPanel } from './ways';

const ICONS: Record<ReturnType<typeof capabilities>[number]['id'], LucideIcon> =
  {
    retouch: ScanFaceIcon,
    design: WandSparklesIcon,
    models: SparklesIcon,
    files: FolderOpenIcon,
    merge: CombineIcon,
    library: LibraryIcon,
  };

/** The orb's four colours, across the words that are the AI's. */
const AI_TEXT =
  'bg-[linear-gradient(100deg,var(--orb-1),var(--orb-2)_38%,var(--orb-3)_68%,var(--orb-4))] bg-clip-text text-transparent';

/** A section's small name over its title. */
function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
      {children}
    </span>
  );
}

function SectionTitle({
  id,
  eyebrow,
  title,
  text,
}: {
  id: string;
  eyebrow: string;
  title: string;
  text?: string;
}) {
  return (
    <div className="grid max-w-3xl content-start gap-4">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2
        id={id}
        className="text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.05] font-light tracking-[-0.035em] text-balance"
      >
        {title}
      </h2>
      {text ? (
        <p className="max-w-2xl text-lg text-muted-foreground text-pretty">
          {text}
        </p>
      ) : null}
    </div>
  );
}

/** A capability: its icon, name and line, over what it shows. */
function Capability({
  t,
  id,
  className,
  children,
}: {
  t: Translate;
  id: ReturnType<typeof capabilities>[number]['id'];
  className?: string;
  children?: ReactNode;
}) {
  const item = capabilities(t).find((each) => each.id === id);
  if (!item) return null;
  const Icon = ICONS[id];
  return (
    <li
      className={cn(
        'grid min-w-0 grid-cols-1 content-start gap-4 overflow-hidden rounded-3xl border bg-card p-6',
        className,
      )}
    >
      {children}
      <div className="grid gap-2">
        <Icon aria-hidden className="size-4 text-brand" />
        <h3 className="text-lg font-normal tracking-tight whitespace-nowrap">
          {item.title}
        </h3>
        <p className="text-sm text-muted-foreground text-pretty">{item.text}</p>
      </div>
    </li>
  );
}

/** A finished sample as a picture in a capability. */
function Made({ t, sample }: { t: Translate; sample: Sample }) {
  return (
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
    </span>
  );
}

/** The samples in rows of about this much width over height. */
const ROW_SHAPE = 2.8;

/** Samples in rows, each row filled until it is about `ROW_SHAPE` wide. */
function rowsOf(samples: readonly Sample[]): Sample[][] {
  const rows: Sample[][] = [[]];
  let shape = 0;
  for (const sample of samples) {
    if (shape >= ROW_SHAPE) {
      rows.push([]);
      shape = 0;
    }
    rows[rows.length - 1].push(sample);
    shape += sample.width / sample.height;
  }
  return rows;
}

/** One photo three times, darker and brighter: what HDR merges. */
function Exposures({ sample }: { sample: Sample }) {
  const shots = [
    { stops: '−2 EV', light: 0.45, turn: -7 },
    { stops: '0 EV', light: 1, turn: 0 },
    { stops: '+2 EV', light: 1.65, turn: 7 },
  ];
  return (
    <div aria-hidden className="flex h-44 items-center justify-center">
      {shots.map((shot) => (
        <span
          key={shot.stops}
          className="-mx-3 grid gap-2 justify-items-center"
          style={{ rotate: `${shot.turn}deg` }}
        >
          <span
            className="relative block h-32 w-24 overflow-hidden rounded-xl border-2 border-card bg-muted shadow-lg"
            style={{ filter: `brightness(${shot.light})` }}
          >
            <Image
              src={stepImage(sample, 0)}
              alt=""
              fill
              unoptimized
              className="object-cover"
            />
          </span>
          <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground">
            {shot.stops}
          </span>
        </span>
      ))}
    </div>
  );
}

/** Finished pictures with their stars, as the library keeps them. */
function Rated({ samples }: { samples: Sample[] }) {
  return (
    <ul aria-hidden className="grid grid-cols-3 gap-2.5">
      {samples.map((sample, index) => (
        <li key={sample.id} className="grid min-w-0 gap-1.5">
          <span className="relative block aspect-square overflow-hidden rounded-xl bg-muted">
            <Image
              src={finalImage(sample)}
              alt=""
              fill
              unoptimized
              className="object-cover"
            />
            <span
              className="absolute top-1.5 right-1.5 size-2 rounded-full"
              style={{ background: `var(--mark-${index + 2})` }}
            />
          </span>
          <span className="flex gap-0.5 text-brand">
            {[0, 1, 2, 3, 4].map((star) => (
              <StarIcon
                key={star}
                className={cn(
                  'size-3',
                  star < 5 - index ? 'fill-current' : 'text-foreground/20',
                )}
              />
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The site's home: the Mac app's page (the design canvas, 901). The app at
 * work at the top (Claude making the samples in its window), the two ways
 * in (by hand, by saying it), what it does, the samples to replay, how
 * Claude pairs, questions, and the download again. The web has no editor.
 */
export function HomePage({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const t = translatorFor(locale);
  const rooftop = sampleById('rooftop') ?? SAMPLES[0];
  const portrait = sampleById('portrait') ?? SAMPLES[0];
  const logo = sampleById('ring-logo') ?? SAMPLES[0];
  const autumn = sampleById('autumn-sale') ?? SAMPLES[0];
  const spring = sampleById('spring-menu') ?? SAMPLES[0];
  return (
    // `data-page-text`: the page's titles wrap like its sentences.
    <div data-page-text className="flex w-full flex-1 flex-col font-studio">
      <SiteHeader t={t}>
        <span className="flex flex-1 items-center gap-2 font-medium whitespace-nowrap">
          <AiMark dot={4} />
          {siteConfig.name}
        </span>
        <nav
          aria-label={t('Sections')}
          className="flex items-center gap-6 text-sm max-md:hidden"
        >
          <a href="#app" className={SITE_LINK}>
            {t('The app')}
          </a>
          <a href="#samples" className={SITE_LINK}>
            {t('Samples')}
          </a>
          <a href="#claude" className={SITE_LINK}>
            {t('Pair Claude')}
          </a>
          <a href="#questions" className={SITE_LINK}>
            {t('Questions')}
          </a>
        </nav>
      </SiteHeader>

      <main className="grid grid-cols-1 gap-32 pb-32 sm:gap-44">
        <section
          aria-labelledby="home-title"
          className="relative isolate overflow-x-clip px-4 pt-10 sm:pt-16 lg:px-8"
        >
          {/* The orb's light behind the window, and the app's dot grid. */}
          <div
            aria-hidden
            className="absolute inset-x-0 top-[22rem] -z-10 h-[52rem] opacity-70 blur-3xl [background:radial-gradient(38%_42%_at_24%_50%,color-mix(in_oklab,var(--orb-1)_55%,transparent),transparent_70%),radial-gradient(36%_40%_at_78%_46%,color-mix(in_oklab,var(--orb-2)_50%,transparent),transparent_70%),radial-gradient(34%_36%_at_54%_80%,color-mix(in_oklab,var(--orb-4)_40%,transparent),transparent_70%),radial-gradient(30%_30%_at_60%_30%,color-mix(in_oklab,var(--orb-3)_40%,transparent),transparent_70%)]"
          />
          <div
            aria-hidden
            className="absolute inset-0 -z-10 bg-[radial-gradient(var(--dot)_1px,transparent_1.2px)] bg-size-[22px_22px] [mask-image:linear-gradient(to_bottom,#000_0%,transparent_38rem)]"
          />
          <div className="mx-auto grid max-w-4xl justify-items-center gap-7 text-center">
            <span className="flex h-8 items-center gap-2.5 rounded-full border bg-background/70 px-3.5 text-[13px] whitespace-nowrap backdrop-blur">
              <AiMark dot={4} />
              {t('Toollyst Photo for Mac')}
            </span>
            <h1
              id="home-title"
              className="text-[clamp(3rem,8.4vw,7.25rem)] leading-[0.94] font-light tracking-[-0.05em] text-balance"
            >
              <span className="block">{t('Edit by hand.')}</span>{' '}
              <span className={cn('block pb-[0.1em]', AI_TEXT)}>
                {t('Or just say it.')}
              </span>
            </h1>
            <p className="max-w-2xl text-lg text-muted-foreground text-pretty sm:text-xl">
              {t(
                'A photo editor and design app for Mac, with layers, masks, retouching, type and vectors. Ask Claude, and it builds the same layers you would, so you can open each one and change it.',
              )}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
              <Download t={t} size="lg" />
              <Link
                href={localePath(locale, samplePath(rooftop))}
                className="flex h-11 items-center gap-2 rounded-full px-1 text-[15px] whitespace-nowrap text-muted-foreground underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <PlayIcon aria-hidden className="size-3.5 fill-current" />
                {t('Watch Claude make a poster')}
              </Link>
            </div>
            <p className="font-mono text-xs whitespace-nowrap text-muted-foreground">
              {t('Free · No ads · Your photos stay on your Mac')}
            </p>
          </div>
          <div className="mx-auto mt-16 max-w-6xl sm:mt-20">
            <AppShowcase samples={SAMPLES} />
          </div>
        </section>

        <section
          id="app"
          aria-labelledby="home-ways"
          className="mx-auto grid w-full max-w-6xl scroll-mt-8 grid-cols-1 gap-12 px-4 lg:px-8"
        >
          <SectionTitle
            id="home-ways"
            eyebrow={t('Two ways in')}
            title={t('Your hands or your words. The same layers.')}
          />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="grid min-w-0 grid-cols-1 content-start gap-8 rounded-3xl border bg-card p-6 sm:p-8">
              <div className="grid gap-2">
                <h3 className="text-2xl font-light tracking-tight whitespace-nowrap">
                  {t('By hand')}
                </h3>
                <p className="text-muted-foreground text-pretty">
                  {t(
                    'Layers, masks, blend modes, retouching, type and shapes, with the keys you know. Every setting is there to open.',
                  )}
                </p>
              </div>
              <HandPanel t={t} sample={rooftop} />
            </div>
            <div className="grid min-w-0 grid-cols-1 content-start gap-8 rounded-3xl border bg-card p-6 sm:p-8">
              <div className="grid gap-2">
                <h3
                  className={cn(
                    'w-fit text-2xl font-light tracking-tight whitespace-nowrap',
                    AI_TEXT,
                  )}
                >
                  {t('Or just say it')}
                </h3>
                <p className="text-muted-foreground text-pretty">
                  {t(
                    'Tell Claude what you want. It adds the layers you would, checks its work, and you keep what it suggests or throw it away.',
                  )}
                </p>
              </div>
              <SayPanel t={t} sample={rooftop} />
            </div>
          </div>
        </section>

        <section
          aria-labelledby="home-does"
          className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-12 px-4 lg:px-8"
        >
          <SectionTitle
            id="home-does"
            eyebrow={t('What it does')}
            title={t('Photos, design and print, in one app.')}
            text={t(
              'What you would reach for in a photo editor, a design tool and a photo library, in one window, at home on your Mac.',
            )}
          />
          <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            <Capability
              t={t}
              id="retouch"
              className="md:col-span-2 lg:row-span-2 lg:grid-rows-[minmax(0,1fr)_auto] lg:content-stretch"
            >
              <div className="relative aspect-[4/3] md:aspect-[16/10] lg:aspect-auto">
                <BeforeAfter
                  sample={portrait}
                  className="absolute inset-0 aspect-auto md:aspect-auto"
                />
              </div>
            </Capability>
            <Capability t={t} id="design">
              <Made t={t} sample={logo} />
            </Capability>
            <Capability t={t} id="models">
              <ul
                aria-label={t('On your Mac')}
                className="flex flex-wrap gap-1.5 text-xs"
              >
                {modelUses(t).map((use) => (
                  <li
                    key={use}
                    className="flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 whitespace-nowrap"
                  >
                    <AiMark dot={3} />
                    {use}
                  </li>
                ))}
              </ul>
            </Capability>
            <Capability t={t} id="files">
              <ul
                aria-label={t('Opens')}
                className="flex flex-wrap gap-1.5 font-mono text-xs"
              >
                {FORMATS.map((format) => (
                  <li
                    key={format}
                    className="rounded-md border bg-background px-2 py-1 whitespace-nowrap"
                  >
                    {format}
                  </li>
                ))}
              </ul>
            </Capability>
            <Capability t={t} id="merge">
              <Exposures sample={rooftop} />
            </Capability>
            <Capability t={t} id="library">
              <Rated samples={[autumn, spring, portrait]} />
            </Capability>
          </ul>
        </section>

        <section
          id="samples"
          aria-labelledby="home-samples"
          className="mx-auto grid w-full max-w-6xl scroll-mt-8 grid-cols-1 gap-12 px-4 lg:px-8"
        >
          <SectionTitle
            id="home-samples"
            eyebrow={t('Samples')}
            title={t('Made in the app. Watch how.')}
            text={t(
              'Claude made each of these in the Mac app. Move over one to see its steps, or open it to watch every step and every check.',
            )}
          />
          {/* Rows of one height that fill the width, each card in its
              picture's shape; one above another on a phone. */}
          <div className="grid grid-cols-1 gap-10">
            {rowsOf(SAMPLES).map((row) => (
              <ul
                key={row[0].id}
                className="flex gap-5 max-sm:flex-col max-sm:gap-10"
              >
                {row.map((sample) => (
                  <li
                    key={sample.id}
                    className="min-w-0"
                    style={{ flex: `${sample.width / sample.height} 1 0%` }}
                  >
                    <SampleCard
                      sample={sample}
                      href={localePath(locale, samplePath(sample))}
                    />
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </section>

        <section
          id="claude"
          aria-labelledby="home-claude"
          className="mx-auto grid w-full max-w-6xl scroll-mt-8 grid-cols-1 gap-12 px-4 lg:px-8"
        >
          <SectionTitle
            id="home-claude"
            eyebrow={t('Pair Claude')}
            title={t('You decide what Claude may do.')}
            text={t(
              'Claude Desktop or Claude Code connects to the app on your Mac. Change your mind at any time; it applies from the next thing Claude does.',
            )}
          />
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <ul className="grid content-start gap-2">
              {claudeModes(t).map((mode) => (
                <li
                  key={mode.name}
                  className="grid gap-1 rounded-2xl border bg-card px-5 py-4"
                >
                  <span className="font-medium whitespace-nowrap">
                    {mode.name}
                  </span>
                  <p className="text-sm text-muted-foreground">{mode.text}</p>
                </li>
              ))}
            </ul>
            <StepList steps={pairSteps(t)} />
          </div>
        </section>

        <section
          id="questions"
          aria-labelledby="home-questions"
          className="mx-auto grid w-full max-w-6xl scroll-mt-8 grid-cols-1 gap-12 px-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:px-8"
        >
          <SectionTitle
            id="home-questions"
            eyebrow={t('Questions')}
            title={t('Before you download')}
          />
          <FaqList items={homeFaq(t)} />
        </section>

        <section
          aria-labelledby="home-start"
          className="relative isolate grid justify-items-center gap-7 overflow-x-clip px-4 text-center"
        >
          <DotOrb state="on" size="min(20rem, 64vw)" />
          <h2
            id="home-start"
            className="text-[clamp(2.5rem,6vw,4.75rem)] leading-none font-light tracking-[-0.045em]"
          >
            {t('Bring a photo. Or just an idea.')}
          </h2>
          <Download t={t} size="lg" />
        </section>
      </main>

      <SiteFooter locale={locale} path="/" />

      <JsonLd data={homeJsonLd(locale)} />
    </div>
  );
}
