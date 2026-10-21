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

/** Where the hero is, before the picture starts to come apart. */
const HERO = -2;
/** While the picture comes apart, before the first layer is told. */
const INTRO = -1;

/** How far down the section (0–1) each part of the story runs. */
const INTRO_FROM = 0.04;
const STEPS_FROM = 0.2;
const STEPS_TO = 0.96;

/** One plane: a step that added a layer, and its picture's number. */
type Plane = { step: SampleStep; index: number };

/**
 * The steps that leave a layer: the first opens the photo (the plane at the
 * bottom); files opened after it go into a layer the next step makes, and a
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

/**
 * The page's first screen, and the story of how its picture was made. The
 * finished picture stands beside the hero; scrolling on, it tips over and
 * comes apart into the pictures after each layer the AI added, and each one
 * is told in turn (what the AI said, what it called) while the planes above
 * it fade, so the stack builds up to it. The section is tall and its stage
 * stays in place (sticky) while it scrolls; where it is goes to CSS as
 * `--p` (0–1), so the planes follow the scroll without React. With less
 * motion nothing moves: the finished picture stays and every layer is
 * listed under the hero. Every word is in the page's HTML.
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
      story.style.setProperty('--p', progress.toFixed(4));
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
      className="relative isolate h-[calc(var(--n)*80svh_+_100svh)] [--p:0] motion-reduce:h-auto"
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
        className="absolute inset-0 -z-10 bg-[radial-gradient(var(--dot)_1px,transparent_1.2px)] bg-size-[22px_22px] [mask-image:linear-gradient(to_bottom,#000_0%,transparent_44rem)]"
      />

      <div className="sticky top-0 mx-auto grid h-svh max-w-7xl grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-6 overflow-x-clip px-4 pt-6 pb-4 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:grid-rows-1 lg:items-center lg:gap-10 lg:px-8 lg:py-0 motion-reduce:static motion-reduce:h-auto motion-reduce:items-start">
        <div className="grid min-w-0 grid-cols-1 motion-reduce:gap-10">
          <div className={cn(turn, shown(HERO))}>{hero}</div>

          <div className={cn('grid content-start gap-5', turn, shown(INTRO))}>
            <span className="font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
              {t('How this picture was made')}
            </span>
            <h2 className="text-[clamp(2rem,4.6vw,3.75rem)] leading-[1.02] font-light tracking-[-0.045em] text-balance">
              {t('Every step is a layer you can open.')}
            </h2>
            <p className="max-w-lg text-muted-foreground text-pretty sm:text-lg">
              {t(
                'Each plane is the picture after one layer the AI added. Nothing is painted over: in the app, open any layer and change it by hand.',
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
                <span
                  aria-hidden
                  className="flex max-w-lg gap-1 pt-2 motion-reduce:hidden"
                >
                  {planes.map((plane, tick) => (
                    <span
                      key={plane.step.name}
                      className={cn(
                        'h-0.5 flex-1 rounded-full',
                        tick <= at ? 'bg-foreground' : 'bg-foreground/15',
                      )}
                    />
                  ))}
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
        </div>

        <Stack sample={sample} planes={planes} part={part} />
      </div>
    </section>
  );
}

/**
 * The planes, the finished one on top. Before they come apart only it shows,
 * leaning like a window on a desk; then the stack tips over and they spread
 * apart along its depth (`--apart`). The plane being told lifts and is
 * outlined, the ones under it dim, the ones above it nearly go.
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
  const middle = (planes.length - 1) / 2;
  return (
    <div
      aria-hidden
      data-stack
      className="relative grid min-h-0 place-items-center [perspective:2200px] motion-reduce:sticky motion-reduce:top-10 motion-reduce:self-start [--apart:clamp(0,(var(--p)_-_0.03)/0.15,1)] [--tilt:clamp(0,var(--p)/0.12,1)]"
    >
      <div className="relative aspect-(--ratio) w-[min(100%,calc(30svh*var(--ratio)))] [container-type:inline-size] [transform-style:preserve-3d] [transform:rotateX(calc(6deg_+_50deg*var(--tilt)))_rotateY(calc(-16deg_+_16deg*var(--tilt)))_rotateZ(calc(-38deg*var(--tilt)))_scale(calc(1_-_0.3*var(--apart)))] sm:w-[min(100%,calc(44svh*var(--ratio)))] lg:w-[min(100%,calc(62svh*var(--ratio)))] motion-reduce:[transform:rotateX(6deg)_rotateY(-16deg)]">
        {planes.map(({ step, index }, at) => {
          const top = at === planes.length - 1;
          const told = part >= 0;
          return (
            <div
              key={step.name}
              className="absolute inset-0 [transform-style:preserve-3d]"
              style={{
                transform: `translateZ(calc(${at - middle} * 14cqw * var(--apart)))`,
              }}
            >
              <div
                className={cn(
                  'absolute inset-0 overflow-hidden rounded-[2cqw] transition-[opacity,transform,box-shadow] duration-500 ease-out',
                  told && part === at
                    ? 'shadow-[0_0_0_2px_var(--orb-1),0_40px_80px_-30px_rgb(0_0_0/70%)] [transform:translateZ(6cqw)]'
                    : 'shadow-[0_0_0_1px_rgb(255_255_255/14%),0_40px_80px_-30px_rgb(0_0_0/60%)]',
                  told && at > part && 'opacity-[0.08]',
                  told && at < part && 'opacity-60',
                )}
                // Under the top, a plane shows only as they come apart, so
                // the stack never shows two pictures in one place.
                style={top || told ? undefined : { opacity: 'var(--apart)' }}
              >
                <Image
                  src={stepImage(sample, index)}
                  alt=""
                  fill
                  unoptimized
                  className="bg-muted object-cover"
                />
                <span
                  className={cn(
                    'absolute top-[3cqw] left-[3cqw] rounded-md px-2 py-0.5 font-mono text-[max(11px,2.6cqw)] whitespace-nowrap text-white transition-[opacity,background-color] duration-500',
                    told && part === at ? 'bg-(--orb-1)' : 'bg-black/60',
                    told ? 'opacity-100' : 'opacity-0',
                  )}
                >
                  {two(at + 1)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
