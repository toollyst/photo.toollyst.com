'use client';

import { Image, Link } from '@photo/editor/host';
import { useLocalePath, useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { ArrowRightIcon } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  RequestCard,
  type Sample,
  type SampleStep,
  samplePath,
  stepImage,
} from '../../../entities/sample';
import { usePictureStack } from '../../../shared/lib/picture-stack';

/** Where the hero is, beside the finished picture. */
const HERO = -2;
/** Back at the photo as opened, before the first layer is told. */
const INTRO = -1;

/** How far down the section (0–1) each part of the story runs. */
const INTRO_FROM = 0.04;
const STEPS_FROM = 0.2;
const STEPS_TO = 0.96;

/** One plane: a step that added a layer, and its picture's number. */
type Plane = { step: SampleStep; index: number };

/**
 * The steps that leave a layer: the first opens the photo (the strip's
 * first); files opened after it go into a layer the next step makes, and a
 * check changes nothing.
 */
const planesOf = (sample: Sample): Plane[] =>
  sample.steps.flatMap((step, index) =>
    (step.tool === 'open_file' && index > 0) || step.tool === 'check'
      ? []
      : [{ step, index }],
  );

/** What the words beside the picture tell at `progress` down the section. */
function partAt(progress: number, planes: number): number {
  if (progress < INTRO_FROM) return HERO;
  if (progress < STEPS_FROM) return INTRO;
  const along = (progress - STEPS_FROM) / (STEPS_TO - STEPS_FROM);
  return Math.min(planes - 1, Math.floor(along * planes));
}

const two = (n: number) => String(n).padStart(2, '0');

/** On a tablet the hero and the intro take the step's place and the map's. */
const WIDE = 'motion-safe:sm:max-lg:col-span-full';

/** The picture's width: the phone's whole width, else as tall as fits. */
const PICTURE_W =
  'w-[min(100%,calc(30svh*var(--ratio)))] sm:w-[min(100%,calc(46svh*var(--ratio)))] lg:w-[min(100%,calc(56svh*var(--ratio)))]';

/**
 * The page's first screen, and the story of how its picture was made. The
 * finished picture stands beside the hero; scrolling on, it goes back to
 * the photo as opened and changes in place to the picture after each layer
 * the AI added, each told in turn (what the AI said, what it called). The
 * section is tall and its stage stays in place (sticky) while it scrolls.
 * With less motion nothing moves: the finished picture stays and every
 * layer is listed under the hero. Every word is in the page's HTML.
 */
export function LayerStory({
  sample,
  hero,
}: {
  sample: Sample;
  /** The hero's words: the page's title, what it is, the ways on. */
  hero: ReactNode;
}) {
  const t = useT();
  const path = useLocalePath();
  const planes = planesOf(sample);
  const section = useRef<HTMLElement>(null);
  const [part, setPart] = useState(HERO);

  useEffect(() => {
    const story = section.current;
    if (!story) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const box = story.getBoundingClientRect();
      const run = box.height - window.innerHeight;
      const progress = run > 0 ? Math.min(1, Math.max(0, -box.top / run)) : 0;
      setPart(partAt(progress, planes.length));
    };
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => {
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
      cancelAnimationFrame(frame);
    };
  }, [planes.length]);

  const last = planes.length - 1;
  const next = part >= 0 && part < last ? planes[part + 1] : null;
  const shown = (at: number) =>
    part === at
      ? 'visible translate-y-0 opacity-100'
      : cn(
          'invisible opacity-0',
          part > at ? '-translate-y-4' : 'translate-y-4',
        );
  // The words take turns in one place; with less motion they are a list.
  const turn =
    'col-start-1 row-start-1 transition-[opacity,translate,visibility] duration-500 ease-out motion-reduce:visible motion-reduce:col-auto motion-reduce:row-auto motion-reduce:translate-y-0 motion-reduce:opacity-100 motion-reduce:transition-none';

  return (
    <section
      ref={section}
      aria-labelledby="home-title"
      data-part={part}
      className="relative isolate h-[calc(var(--n)*80svh_+_100svh)] motion-reduce:h-auto"
      style={
        {
          '--n': planes.length,
          '--ratio': `${sample.width} / ${sample.height}`,
        } as CSSProperties
      }
    >
      {/* The orb's light behind the picture, and the app's dot grid. */}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 h-[56rem] opacity-60 blur-3xl [background:radial-gradient(36%_42%_at_70%_44%,color-mix(in_oklab,var(--orb-1)_55%,transparent),transparent_70%),radial-gradient(30%_36%_at_88%_26%,color-mix(in_oklab,var(--orb-3)_40%,transparent),transparent_70%),radial-gradient(30%_32%_at_58%_82%,color-mix(in_oklab,var(--orb-4)_40%,transparent),transparent_70%)]"
      />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[radial-gradient(var(--dot)_1px,transparent_1.2px)] bg-size-[22px_22px] [mask-image:linear-gradient(to_bottom,black_0%,transparent_44rem)]"
      />

      <div className="sticky top-0 mx-auto grid h-svh max-w-7xl grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-6 overflow-x-clip px-4 pt-0 pb-4 sm:pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:grid-rows-1 lg:items-center lg:gap-10 lg:px-8 lg:py-0 motion-reduce:static motion-reduce:h-auto motion-reduce:items-start">
        <div className="grid min-w-0 grid-cols-1 max-lg:row-start-2 motion-reduce:gap-10 motion-safe:sm:max-lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] motion-safe:sm:max-lg:gap-x-8">
          <div className={cn(turn, WIDE, shown(HERO))}>{hero}</div>

          <div
            className={cn('grid content-start gap-5', turn, WIDE, shown(INTRO))}
          >
            <span className="font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
              {t('How this picture was made')}
            </span>
            <h2 className="text-[clamp(2rem,4.6vw,3.75rem)] leading-[1.02] font-light tracking-[-0.045em] text-balance">
              {t('Every step is a layer you can open.')}
            </h2>
            <p className="max-w-lg text-muted-foreground text-pretty sm:text-lg">
              {t(
                'Scroll on, and the photo changes with each layer the AI added. Nothing is painted over: in the app, open any layer and change it by hand.',
              )}
            </p>
            <RequestCard
              sample={sample}
              className="max-w-lg rounded-2xl border bg-background/70 p-4 text-[15px] leading-snug backdrop-blur max-sm:hidden"
            />
          </div>

          <ol className="contents motion-reduce:grid motion-reduce:gap-8">
            {planes.map(({ step }, at) => (
              <li
                key={step.name}
                className={cn('grid content-start gap-4', turn, shown(at))}
              >
                <span className="font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
                  {t('Step {n} of {count}', {
                    n: at + 1,
                    count: planes.length,
                  })}
                </span>
                <h3 className="text-[clamp(1.75rem,3.6vw,3rem)] leading-[1.05] font-light tracking-[-0.04em] text-balance">
                  {t(step.name)}
                </h3>
                <p className="max-w-lg text-[15px] text-muted-foreground text-pretty [overflow-wrap:anywhere] sm:text-lg">
                  {t(step.say)}
                </p>
                <span className="w-fit rounded-md border px-2 py-0.5 font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                  {step.tool}
                </span>
                {at === last ? (
                  <Link
                    href={path(samplePath(sample))}
                    className="group flex h-9 w-fit items-center gap-2 rounded-full text-sm whitespace-nowrap underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    {t('Watch every step')}
                    <ArrowRightIcon
                      aria-hidden
                      className="size-3.5 transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none"
                    />
                  </Link>
                ) : null}
              </li>
            ))}
          </ol>

          {/* On a tablet, beside the step: every step, this one lit. */}
          <ol
            aria-hidden
            className={cn(
              'col-start-2 row-start-1 hidden content-start gap-0.5 transition-opacity duration-500 motion-safe:sm:max-lg:grid',
              part >= 0 ? 'opacity-100' : 'opacity-0',
            )}
          >
            {planes.map(({ step }, at) => (
              <li
                key={step.name}
                className={cn(
                  'flex items-baseline gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-300',
                  at === part
                    ? 'bg-accent text-foreground'
                    : at < part
                      ? 'text-foreground'
                      : 'text-muted-foreground',
                )}
              >
                <span className="font-mono text-[11px] text-muted-foreground">
                  {two(at + 1)}
                </span>
                <span className="whitespace-nowrap">{t(step.name)}</span>
              </li>
            ))}
          </ol>
        </div>

        <Stack sample={sample} planes={planes} part={part} />

        {/* On a phone or a tablet, the next step waits at the foot (where it fits). */}
        <p
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-x-4 bottom-5 hidden gap-1.5 opacity-0 transition-opacity duration-500 motion-safe:max-lg:[@media(min-height:780px)]:grid',
            next && 'opacity-35',
          )}
        >
          <span className="font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
            {next
              ? t('Step {n} of {count}', {
                  n: part + 2,
                  count: planes.length,
                })
              : null}
          </span>
          <span className="text-2xl font-light tracking-[-0.03em] whitespace-nowrap">
            {next ? t(next.step.name) : null}
          </span>
        </p>
      </div>
    </section>
  );
}

/**
 * The picture, standing as it would on the app's stage, and the strip of
 * its steps under it. Beside the hero it is the finished picture; then it
 * starts again from the photo as opened and changes in place to the
 * picture after each layer as it is told, so what each one did shows. The
 * strip says where the story is. The finished picture is the first screen's
 * and comes first; each later one a little before its step.
 */
function Stack({
  sample,
  planes,
  part,
}: {
  sample: Sample;
  planes: Plane[];
  part: number;
}) {
  const last = planes.length - 1;
  // Beside the hero, the finished picture; before the first layer, the photo.
  const stack = usePictureStack({
    first: last,
    want: part === HERO ? last : Math.max(0, part),
    along: Math.max(-1, part),
  });
  const shown = stack.shown;
  return (
    <div
      aria-hidden
      data-stack
      className="grid min-h-0 content-start justify-items-center gap-3 max-lg:row-start-1 sm:gap-4 lg:content-center motion-reduce:sticky motion-reduce:top-10 motion-reduce:self-start max-lg:motion-reduce:static"
    >
      <div
        className={cn(
          'relative aspect-(--ratio) overflow-hidden bg-muted max-sm:-mx-4 max-sm:w-[calc(100%+2rem)] sm:rounded-2xl sm:shadow-picture',
          PICTURE_W,
        )}
      >
        {planes.map(({ step, index }, at) =>
          stack.asks(at) ? (
            <Image
              key={step.name}
              src={stepImage(sample, index)}
              alt=""
              fill
              unoptimized
              {...stack.picture(at)}
              className={cn(
                'object-cover transition-opacity duration-500 ease-out motion-reduce:transition-none',
                at === shown ? 'opacity-100' : 'opacity-0',
              )}
            />
          ) : null,
        )}
        <span
          className={cn(
            'absolute top-3 left-3 rounded-md bg-black/60 px-2 py-0.5 font-mono text-xs whitespace-nowrap text-white backdrop-blur transition-opacity duration-500',
            part >= 0 ? 'opacity-100' : 'opacity-0',
          )}
        >
          {two(shown + 1)} / {two(planes.length)}
        </span>
      </div>
      {/* On a phone or a tablet, a bar for the steps. */}
      <ol
        className={cn(
          'grid auto-cols-fr grid-flow-col gap-1 transition-opacity duration-500 max-sm:w-full lg:hidden motion-reduce:hidden',
          PICTURE_W,
          part === HERO ? 'opacity-0' : 'opacity-100',
        )}
      >
        {planes.map(({ step }, at) => (
          <li
            key={step.name}
            className={cn(
              'h-1 rounded-full transition-colors duration-500',
              at <= part ? 'bg-foreground' : 'bg-foreground/15',
            )}
          />
        ))}
      </ol>
      <ol className={cn('flex gap-1.5 max-lg:hidden', PICTURE_W)}>
        {planes.map(({ step, index }, at) => (
          <li
            key={step.name}
            className={cn(
              'relative aspect-(--ratio) min-w-0 flex-1 overflow-hidden rounded-md bg-muted transition-[opacity,box-shadow] duration-500',
              part >= 0 && at === part
                ? 'opacity-100 shadow-[0_0_0_2px_var(--orb-1)]'
                : part >= 0 && at < part
                  ? 'opacity-80'
                  : 'opacity-35',
            )}
          >
            {/* The same files as the planes: after the first screen's. */}
            {stack.firstIn ? (
              <Image
                src={stepImage(sample, index)}
                alt=""
                fill
                unoptimized
                className="bg-muted object-cover"
              />
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
