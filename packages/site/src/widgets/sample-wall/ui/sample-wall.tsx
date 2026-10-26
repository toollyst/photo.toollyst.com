import { Image, Link } from '@photo/editor/host';
import { type Locale, localePath, type Translate } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import type { CSSProperties, ReactNode } from 'react';

import { finalImage, type Sample, samplePath } from '../../../entities/sample';

/** How many rows the wall has; each has every sample, from a different one. */
const ROWS = 3;

/** The cards' coloured shadows and slight tilts, one after another. */
const SHADOWS = [
  'shadow-[8px_8px_0_var(--pop-violet)]',
  'shadow-[8px_8px_0_var(--pop-sky)]',
  'shadow-[8px_8px_0_var(--pop-mint)]',
  'shadow-[8px_8px_0_var(--pop-tang)]',
];
const TILT = [-2, 1.5, -1, 2, 1.5, -2, 1, -1.5];

/**
 * The rows drift sideways, each its own way, and stop under the mouse or
 * focus so a picture can be picked; with less motion they stand still.
 */
const WALL_CSS = `
@keyframes site-wall-drift { to { transform: translateX(-50%); } }
.site-wall-row {
  animation: site-wall-drift var(--drift) linear infinite;
  animation-direction: var(--way);
}
.site-wall:hover .site-wall-row,
.site-wall:focus-within .site-wall-row { animation-play-state: paused; }
@media (prefers-reduced-motion: reduce) {
  .site-wall-row { animation: none; }
}
`;

/** Row `row` of the wall: every sample, starting further along each row. */
const rowOf = (samples: readonly Sample[], row: number) => {
  const from = (row * 8) % samples.length;
  return [...samples.slice(from), ...samples.slice(0, from)];
};

/**
 * The page's end (the design canvas, 930): every finished sample on tilted
 * rows that drift over the night, each a way to its replay, with the last
 * words over it (the parent's `children`). Each row is there twice in a run
 * so the drift never shows its end. A reader gets the first row's first
 * run, every sample once; the rest is only for the eye.
 */
export function SampleWall({
  t,
  locale,
  samples,
  children,
}: {
  t: Translate;
  locale: Locale;
  samples: readonly Sample[];
  children: ReactNode;
}) {
  return (
    <div className="site-wall relative isolate overflow-hidden bg-pop-night text-pop-night-text">
      <style>{WALL_CSS}</style>
      <div className="absolute -inset-x-[40%] -inset-y-32 -z-10 grid -rotate-7 content-center gap-6 lg:-inset-x-[20%] lg:gap-[30px]">
        {Array.from({ length: ROWS }, (_, row) => (
          <ul
            // biome-ignore lint/suspicious/noArrayIndexKey: the rows are fixed
            key={row}
            className="site-wall-row flex w-max gap-5 lg:gap-7"
            style={
              {
                '--drift': `${70 + row * 12}s`,
                '--way': row % 2 ? 'reverse' : 'normal',
              } as CSSProperties
            }
          >
            {[0, 1].map((copy) =>
              rowOf(samples, row).map((sample, at) => (
                <li
                  key={`${copy}-${sample.id}`}
                  aria-hidden={row > 0 || copy > 0 || undefined}
                  style={{ rotate: `${TILT[(at + row) % TILT.length]}deg` }}
                >
                  <Link
                    href={localePath(locale, samplePath(sample))}
                    tabIndex={row > 0 || copy > 0 ? -1 : undefined}
                    aria-label={t(sample.title)}
                    className={cn(
                      'relative block aspect-[4/5] w-[150px] overflow-hidden rounded-[18px] border-3 border-pop-night-text outline-none focus-visible:ring-3 focus-visible:ring-pop-lemon sm:w-[180px] lg:w-[210px]',
                      SHADOWS[(at + row) % SHADOWS.length],
                    )}
                  >
                    <Image
                      src={finalImage(sample)}
                      alt=""
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  </Link>
                </li>
              )),
            )}
          </ul>
        ))}
      </div>
      <div className="pointer-events-none mx-auto grid max-w-[1240px] place-items-center px-4 py-[72px] *:pointer-events-auto sm:px-8 sm:py-24 lg:py-[110px]">
        {children}
      </div>
    </div>
  );
}
