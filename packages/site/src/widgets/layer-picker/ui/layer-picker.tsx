'use client';

import { Image } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

import { type Sample, stepImage } from '../../../entities/sample';
import { usePictureStack } from '../../../shared/lib/picture-stack';
import { YouSaid } from '../../../shared/ui/pop';

/** How long each layer stays while the cover builds itself. */
const STEP_MS = 1800;
/** The layers' slight tilts in the list, one after another. */
const TILT = [-1.5, 1, -0.5, 1.5, -1, 0.5, -1.5, 1];

const two = (n: number) => String(n).padStart(2, '0');

/**
 * A sample built layer by layer (the design canvas, 930): what was asked
 * over its picture, what the AI did for the layer shown, and the layers to
 * tap. The finished picture comes first (the page's largest paint); once it
 * is in and on screen, the picture walks through the layers until a layer
 * is tapped, and stops while it is out of sight. With less motion it waits
 * for a tap. Its two parts are the parent grid's own items (`figure`,
 * `layers` place them): the list is a sideways lane on a phone, pictures
 * on a tablet and a narrow computer window (a strip, then two across), and
 * a list from a wide window up, where the layers' names fit on one line.
 */
export function LayerPicker({
  sample,
  picks,
  asked,
  figureClassName,
  layersClassName,
}: {
  sample: Sample;
  /** The steps shown, by index: those that change the picture. */
  picks: readonly number[];
  /** The request in a few of its own words. */
  asked: string;
  figureClassName?: string;
  layersClassName?: string;
}) {
  const t = useT();
  const last = picks.length - 1;
  const [at, setAt] = useState(last);
  const [furthest, setFurthest] = useState(-1);
  const [held, setHeld] = useState(false);
  const [seen, setSeen] = useState(false);
  const box = useRef<HTMLElement>(null);
  const stack = usePictureStack({ first: last, want: at, along: furthest });

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const watch = new IntersectionObserver(([entry]) =>
      setSeen(Boolean(entry?.isIntersecting)),
    );
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  const plays = stack.firstIn && seen && !held;
  useEffect(() => {
    if (!plays) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(() => {
      const next = (at + 1) % picks.length;
      setFurthest((was) => Math.max(was, next));
      setAt(next);
    }, STEP_MS);
    return () => clearTimeout(timer);
  }, [plays, at, picks.length]);

  const pick = (index: number) => {
    setHeld(true);
    setFurthest((was) => Math.max(was, index));
    setAt(index);
  };
  const shown = stack.shown;

  return (
    <>
      <figure
        ref={box}
        className={cn('m-0 grid min-w-0 gap-4', figureClassName)}
      >
        <YouSaid
          you={t('You')}
          words={t(asked)}
          className="relative z-10 max-w-41/50 -rotate-3 justify-self-end bg-pop-card text-pop-text max-sm:-mb-7 sm:max-w-85 sm:-rotate-2 sm:justify-self-start"
        />
        <div
          data-stack
          className="relative aspect-square overflow-hidden rounded-pop-lg border-4 border-pop-line bg-pop-white shadow-pop-lg rotate-2 sm:shadow-pop-xl lg:rotate-3"
        >
          {picks.map((index, place) =>
            stack.asks(place) ? (
              <Image
                key={index}
                src={stepImage(sample, index)}
                alt={
                  place === shown
                    ? t('{title}, layer {n} of {count}: {name}', {
                        title: t(sample.title),
                        n: place + 1,
                        count: picks.length,
                        name: t(sample.steps[index]?.name ?? ''),
                      })
                    : ''
                }
                fill
                unoptimized
                {...stack.picture(place)}
                className={cn(
                  'object-cover',
                  place === shown ? 'opacity-100' : 'opacity-0',
                )}
              />
            ) : null,
          )}
          <span className="absolute bottom-3 left-3 inline-flex h-7 items-center rounded-full border-2 border-pop-line bg-pop-lemon px-2.5 font-mono text-(length:--pop-type-2xs) tracking-wider whitespace-nowrap text-pop-ink uppercase">
            {t('Layer {n} / {count}', {
              n: two(shown + 1),
              count: picks.length,
            })}
          </span>
        </div>
        {/* Every layer's words in one place: the tallest sets the height, so moving on never shifts the page. */}
        <figcaption className="mt-2 grid min-w-0 *:col-start-1 *:row-start-1">
          {picks.map((index, place) => {
            const each = sample.steps[index];
            return each ? (
              <div
                key={index}
                className={cn(
                  'grid content-start gap-1.5',
                  place === shown ? 'visible' : 'invisible',
                )}
              >
                {/* A layer's tools can be many: they wrap, as its words do. */}
                <p className="m-0 font-mono text-xs tracking-wider text-pop-on-field-accent uppercase [overflow-wrap:anywhere] max-sm:text-(length:--pop-type-2xs)">
                  {t('AI · {tool}', { tool: each.tool })}
                </p>
                <p className="m-0 text-(length:--pop-type-sm) text-pop-on-field-soft text-pretty [overflow-wrap:anywhere] sm:max-xl:text-sm">
                  {t(each.say)}
                </p>
              </div>
            ) : null;
          })}
        </figcaption>
      </figure>

      <fieldset
        aria-label={t('The layers')}
        className={cn(
          'm-0 grid min-w-0 content-start gap-2.5 border-0 p-0',
          layersClassName,
        )}
      >
        <span className="font-mono text-xs tracking-wider whitespace-nowrap text-pop-on-field-soft uppercase max-sm:hidden">
          {t('Layers · tap one')}
        </span>
        <div className="pop-lane -mx-4 flex gap-2.5 overflow-x-auto px-4 pt-1 pb-3.5 sm:mx-0 sm:grid sm:grid-cols-8 sm:gap-3 sm:overflow-visible sm:p-0 lg:grid-cols-2 xl:grid-cols-1 xl:gap-2.5">
          {picks.map((index, place) => {
            const on = place === shown;
            const each = sample.steps[index];
            return (
              <button
                key={index}
                type="button"
                aria-pressed={on}
                onClick={() => pick(place)}
                style={
                  {
                    '--tilt': `${on ? 0 : TILT[place % TILT.length]}deg`,
                  } as CSSProperties
                }
                className={cn(
                  'relative flex flex-none cursor-pointer items-center gap-3 rounded-2xl border-3 border-pop-line p-1.5 pr-3.5 text-left text-sm font-semibold whitespace-nowrap outline-none transition-shadow duration-150 focus-visible:ring-3 focus-visible:ring-pop-violet/50 motion-reduce:transition-none',
                  'sm:block sm:aspect-square sm:overflow-hidden sm:rounded-pop-sm sm:p-0',
                  'xl:flex xl:aspect-auto xl:min-h-13 xl:rotate-(--tilt) xl:p-1.5 xl:pr-3.5 xl:text-(length:--pop-type-sm)',
                  on
                    ? 'bg-pop-violet text-pop-white shadow-pop-sm sm:max-xl:shadow-pop-lg sm:max-xl:ring-3 sm:max-xl:ring-pop-violet'
                    : 'bg-pop-card text-pop-text hover:shadow-pop-sm',
                )}
              >
                <span className="relative size-8.5 flex-none overflow-hidden rounded-pop-xs border-2 border-pop-line bg-pop-white sm:absolute sm:inset-0 sm:size-full sm:rounded-none sm:border-0 xl:relative xl:inset-auto xl:size-9.5 xl:rounded-pop-xs xl:border-2">
                  {stack.firstIn ? (
                    <Image
                      src={stepImage(sample, index)}
                      alt=""
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  ) : null}
                </span>
                <span className="flex-1 sm:max-xl:sr-only">
                  {t(each?.name ?? '')}
                </span>
                <span
                  className={cn(
                    'font-mono text-(length:--pop-type-2xs) tracking-wider max-sm:hidden',
                    'sm:max-xl:absolute sm:max-xl:top-1.5 sm:max-xl:left-1.5 sm:max-xl:rounded-full sm:max-xl:border-2 sm:max-xl:px-1.5',
                    on
                      ? 'sm:max-xl:border-pop-violet sm:max-xl:bg-pop-violet sm:max-xl:text-pop-white'
                      : 'sm:max-xl:border-pop-line sm:max-xl:bg-pop-white sm:max-xl:text-pop-ink xl:opacity-75',
                  )}
                >
                  {two(place + 1)}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}
