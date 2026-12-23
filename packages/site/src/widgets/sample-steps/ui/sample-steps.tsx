'use client';

import { Image } from '@photo/editor/host';
import { rich, useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import {
  type CSSProperties,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';

import {
  isCheck,
  type Sample,
  SampleCredit,
  stepImage,
} from '../../../entities/sample';
import { usePictureStack } from '../../../shared/lib/picture-stack';
import { tiltOf } from '../../../shared/lib/tilt';
import { Say } from '../../../shared/ui/pop';
import { useEndRoom } from '../model/end-room';
import { onPlay } from '../model/play';
import { BESIDE, useStepLine } from '../model/step-line';

/** How long each step stays while the steps play. */
const STEP_MS = 2400;
/** The room left between the band and a card brought out from under it. */
const GAP = 16;

const two = (n: number) => String(n).padStart(2, '0');

const ROUND =
  'grid size-12 flex-none place-items-center rounded-full border-3 border-pop-line bg-pop-card text-pop-text shadow-pop-xs outline-none transition-shadow duration-150 focus-visible:ring-3 focus-visible:ring-pop-violet/50 motion-reduce:transition-none max-sm:size-11';
/** A round button at the end it can't go past: it stays, focused, but nothing moves. */
const round = (end: boolean) =>
  cn(ROUND, end ? 'cursor-default' : 'cursor-pointer hover:shadow-pop-sm');

/**
 * A sample step by step (the design canvas, 950): every step a card (what
 * it is, the tool the AI called, what it said; the checks on mint) beside
 * a picture that stays in place and shows the step, with the step before
 * and the next under it. The scroll leads (`useStepLine`): the card on the
 * line is the step, before the cards and past them the finished picture;
 * a card or the step before and the next scroll their card to the line,
 * and after the last card there is room for it to rest there too
 * (`useEndRoom`). Play (`PlaySteps`) scrolls through the steps from the
 * first, each once its picture is in, until a person scrolls or presses or
 * the tab is hidden; with less motion it only goes to the first. On a
 * tablet and a phone the picture is a band over the cards that stays at
 * the top (a card reached by the keys comes out from under it), the step's
 * name beside it on a tablet, every step's words in one place so the band
 * keeps its height. Every step's words are in the page's HTML; a reader
 * hears the step when they move to it, and when a scroll comes to rest on
 * another, but not each step Play goes by: its first, and where it stops.
 */
export function SampleSteps({ sample }: { sample: Sample }) {
  const t = useT();
  const steps = sample.steps;
  const last = steps.length - 1;
  const [at, setAt] = useState(last);
  // Until a step is gone to, only the finished picture: the stack asks for
  // the steps' a little ahead of the one shown from then on.
  const [moved, setMoved] = useState(false);
  const [playing, setPlaying] = useState(false);
  // Said to a reader: the step they moved to, or a scroll rested on.
  const [said, setSaid] = useState('');
  const saidAt = useRef(-1);
  // How many times a scroll has come to rest: the step there is said once
  // the steps have taken it in.
  const [rested, setRested] = useState(0);
  // Once the script leads the steps (`data-ready`): before, the cards are
  // plain buttons and Play a jump to them.
  const [ready, setReady] = useState(false);
  const stack = usePictureStack({
    first: last,
    want: at,
    along: moved ? at : -1,
  });
  const shown = stack.shown;
  // The band over the cards on a tablet and a phone.
  const band = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const section = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const room = useEndRoom({ section, list, band });

  // What the live region last said, and the frame that says it again.
  const spoken = useRef('');
  const again = useRef(0);
  useEffect(() => () => cancelAnimationFrame(again.current), []);
  /**
   * Says step `to` to a reader, once. The same words again (Play from the
   * first step a second time) are emptied first and said on the next frame:
   * a live region that does not change says nothing.
   */
  const say = (to: number) => {
    if (saidAt.current === to) return;
    saidAt.current = to;
    const words = t('Step {n} of {count}: {name}', {
      n: to + 1,
      count: steps.length,
      name: t(steps[to]?.name ?? ''),
    });
    cancelAnimationFrame(again.current);
    if (words === spoken.current) {
      setSaid('');
      again.current = requestAnimationFrame(() => setSaid(words));
    } else setSaid(words);
    spoken.current = words;
  };
  /** The steps are at step `to`. */
  const reach = (to: number) => {
    setMoved(true);
    setAt(to);
  };
  const bring = useStepLine({
    list,
    band,
    last,
    // On the way the steps change quietly; a reader hears where they rest.
    onStep: (to) => {
      if (to !== at) reach(to);
    },
    onPerson: () => setPlaying(false),
    onRest: () => setRested((n) => n + 1),
  });
  // While the steps play by themselves, nothing is said until they stop.
  const sayRested = useEffectEvent(() => {
    if (moved && !playing) say(at);
  });
  useEffect(() => {
    if (rested) sayRested();
  }, [rested]);
  /** Goes to step `to` and scrolls its card to the line (`said`: aloud). */
  const go = (to: number, said = true) => {
    reach(to);
    if (said) say(to);
    bring(to);
  };
  const move = (by: number) => {
    if (at + by < 0 || at + by > last) return;
    setPlaying(false);
    go(at + by);
  };

  // Play starts at the first step, and a reader's focus goes to the steps;
  // each press is said, even at the step already said.
  const played = useEffectEvent(() => {
    saidAt.current = -1;
    go(0);
    title.current?.focus({ preventScroll: true });
    setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  });
  useEffect(() => onPlay(played), []);

  useEffect(() => {
    const hidden = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, []);

  // Played on quietly, what was said is behind: a scroll that rests back on
  // the step said first says it again.
  const playOn = useEffectEvent(() => {
    saidAt.current = -1;
    go(at + 1, false);
  });
  const playedOut = useEffectEvent(() => {
    setPlaying(false);
    say(last);
  });
  useEffect(() => {
    if (!playing || shown !== at) return;
    if (at >= last) {
      playedOut();
      return;
    }
    const timer = setTimeout(playOn, STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, shown, at, last]);

  // Set once the first effects have run: it shows on the render after them.
  useEffect(() => setReady(true), []);

  // A card reached by the keys under the band (in the window, so the browser
  // doesn't scroll) comes out from under it, once the browser has moved.
  const clearOfBand = (card: HTMLElement) => {
    // From a computer's width the picture is beside the cards, not over them.
    if (!card.matches(':focus-visible') || matchMedia(BESIDE).matches) return;
    requestAnimationFrame(() => {
      const over = band.current?.getBoundingClientRect();
      if (!over) return;
      const top = card.getBoundingClientRect().top;
      if (over.top <= 0 && top < over.bottom + GAP)
        window.scrollBy(0, top - over.bottom - GAP);
    });
  };

  return (
    <section
      ref={section}
      id="steps"
      aria-labelledby="steps-title"
      className="mx-auto grid w-full max-w-(--pop-wrap) scroll-mt-4 grid-cols-1 gap-x-16 px-8 pt-10 pb-26 max-lg:pt-6 max-lg:pb-22 max-sm:px-4 max-sm:pt-2 max-sm:pb-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,calc(min(69.5rem,100%_-_4rem)/1.92))]"
      style={
        {
          '--shape': sample.widest,
        } as CSSProperties
      }
    >
      <h2
        ref={title}
        id="steps-title"
        tabIndex={-1}
        className="pop-display m-0 mb-7 outline-none text-(length:--pop-type-5xl) text-balance max-sm:mb-5 max-sm:text-(length:--pop-type-4xl) sm:text-(length:--pop-type-6xl) lg:col-start-2 lg:row-start-1"
      >
        {rich(t('Step by step. {say}'), {
          say: (
            <Say className="mt-[0.08em] -rotate-2 bg-pop-mint text-pop-ink">
              {t('Each one a layer.')}
            </Say>
          ),
        })}
      </h2>

      {/* The picture holds its place while the cards go by. */}
      <div
        ref={band}
        className="sticky top-0 z-10 -mx-8 grid gap-3 self-start border-b-3 border-pop-line bg-pop-paper px-8 pt-3 pb-3.5 max-sm:-mx-4 max-sm:px-4 sm:max-lg:grid-cols-[auto_minmax(0,1fr)] sm:max-lg:items-center sm:max-lg:gap-6 sm:max-lg:py-4 lg:top-6 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mx-0 lg:gap-5.5 lg:border-0 lg:bg-transparent lg:p-0"
      >
        <div className="relative mx-auto aspect-(--shape) w-[min(15rem,calc(30svh*var(--shape)))] overflow-hidden rounded-pop-md border-3 border-pop-line bg-pop-white shadow-pop-sm sm:w-[min(18rem,calc(26svh*var(--shape)))] sm:rounded-pop-lg sm:border-4 sm:shadow-pop-md lg:w-[min(100%,calc((100svh-12rem)*var(--shape)))] lg:shadow-pop-lg">
          {steps.map((step, index) =>
            stack.asks(index) ? (
              <Image
                // biome-ignore lint/suspicious/noArrayIndexKey: the steps are fixed
                key={index}
                src={stepImage(sample, index)}
                alt={
                  index === shown
                    ? t('{title}, step {n} of {count}: {name}', {
                        title: t(sample.title),
                        n: index + 1,
                        count: steps.length,
                        name: t(step.name),
                      })
                    : ''
                }
                fill
                unoptimized
                {...stack.picture(index)}
                className={cn(
                  'object-contain',
                  index === shown ? 'opacity-100' : 'opacity-0',
                )}
              />
            ) : null,
          )}
          <span className="absolute bottom-3 left-3 inline-flex h-7.5 items-center rounded-full border-2 border-pop-line bg-pop-lemon px-3 font-mono text-(length:--pop-type-2xs) tracking-wider whitespace-nowrap text-pop-ink uppercase max-sm:bottom-2 max-sm:left-2 max-sm:h-6.5 max-sm:px-2.5 max-sm:text-(length:--pop-type-3xs)">
            {t('Step {n} / {count}', {
              n: two(shown + 1),
              count: steps.length,
            })}
          </span>
        </div>

        <div className="grid min-w-0 gap-4 max-sm:gap-0">
          {/* Every step's tool and name in one place: the tallest sets the band's height. */}
          <span
            aria-hidden
            className="grid min-w-0 *:col-start-1 *:row-start-1 max-sm:hidden lg:hidden"
          >
            {steps.map((step, index) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: the steps are fixed
                key={index}
                className={cn(
                  'grid content-end gap-4',
                  index === shown ? 'visible' : 'invisible',
                )}
              >
                <span className="font-mono text-xs tracking-wider text-pop-soft uppercase [overflow-wrap:anywhere]">
                  {t('AI · {tool}', { tool: step.tool })}
                </span>
                <span className="pop-display text-(length:--pop-type-3xl) leading-none tracking-tight [overflow-wrap:anywhere]">
                  {t(step.name)}
                </span>
              </span>
            ))}
          </span>
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              aria-label={t('Step before')}
              aria-disabled={at === 0}
              onClick={() => move(-1)}
              className={round(at === 0)}
            >
              <ChevronLeftIcon aria-hidden className="size-5" />
            </button>
            <span
              aria-hidden
              className="relative h-4 flex-1 overflow-hidden rounded-full border-3 border-pop-line bg-pop-card"
            >
              <span
                className="absolute inset-y-0 left-0 border-r-3 border-pop-line bg-pop-lemon transition-[width] duration-300 motion-reduce:transition-none"
                style={{ width: `${((at + 1) / steps.length) * 100}%` }}
              />
            </span>
            <button
              type="button"
              aria-label={t('Next step')}
              aria-disabled={at === last}
              onClick={() => move(1)}
              className={round(at === last)}
            >
              <ChevronRightIcon aria-hidden className="size-5" />
            </button>
          </div>
          <p aria-live="polite" className="sr-only">
            {said}
          </p>
        </div>
      </div>

      <ol
        ref={list}
        data-ready={ready || undefined}
        className="m-0 grid list-none gap-3.5 p-0 max-lg:mt-7 max-lg:gap-3 max-sm:mt-5 max-sm:gap-2.5 lg:col-start-2 lg:row-start-2"
      >
        {steps.map((step, index) => {
          const on = index === at;
          const check = isCheck(step);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the steps are fixed
            <li key={index}>
              <button
                type="button"
                aria-current={on ? 'step' : undefined}
                onClick={() => {
                  setPlaying(false);
                  go(index);
                }}
                onFocus={(event) => clearOfBand(event.currentTarget)}
                style={{ rotate: `${on ? 0 : tiltOf(index, 0.5)}deg` }}
                className={cn(
                  'grid w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-1.5 rounded-pop-lg border-3 border-pop-line p-4.5 text-left outline-none transition duration-150 focus-visible:ring-3 focus-visible:ring-pop-violet/50 motion-reduce:transition-none max-lg:p-4 max-sm:gap-x-3 max-sm:p-3.5',
                  on
                    ? 'bg-pop-violet text-pop-white shadow-pop-md'
                    : check
                      ? 'bg-pop-field-mint text-pop-on-field hover:shadow-pop-sm'
                      : 'bg-pop-card text-pop-text hover:shadow-pop-sm',
                )}
              >
                <span className="pop-display row-span-3 grid size-13 place-items-center rounded-full border-3 border-current text-(length:--pop-type-xl) max-lg:size-11 max-lg:text-(length:--pop-type-lg) max-sm:size-9.5 max-sm:text-base">
                  {two(index + 1)}
                </span>
                <span className="pop-display text-(length:--pop-type-2xl) leading-tight tracking-tight [overflow-wrap:anywhere] max-lg:text-(length:--pop-type-xl) max-sm:text-(length:--pop-type-lg)">
                  {t(step.name)}
                </span>
                <span className="justify-self-start rounded-pop-xs border-2 border-current px-2 py-0.5 font-mono text-(length:--pop-type-2xs) tracking-wider [overflow-wrap:anywhere]">
                  {t('AI · {tool}', { tool: step.tool })}
                </span>
                <span className="text-base text-pretty [overflow-wrap:anywhere] max-lg:text-(length:--pop-type-sm)">
                  {t(step.say)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <SampleCredit
        sample={sample}
        t={t}
        className="mt-7 max-lg:mt-6 max-sm:mt-5 lg:col-start-2 lg:row-start-3"
      />
      <div
        data-end-room
        aria-hidden
        style={{ height: room }}
        className="lg:col-start-2 lg:row-start-4"
      />
    </section>
  );
}
