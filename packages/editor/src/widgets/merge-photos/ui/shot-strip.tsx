'use client';

import { CheckIcon } from 'lucide-react';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { PageCanvas } from '../../../shared/ui/page-canvas';
import type { HeldShot } from '../model/shots';

/** The photos in a row, in the order they were taken: a press leaves one out, or takes it in again. */
export function ShotStrip({
  shots,
  thumbs,
  out,
  lost,
  reference,
  onToggle,
}: {
  shots: readonly HeldShot[];
  thumbs: ReadonlyMap<string, ImageBitmap>;
  /** Those left out by hand. */
  out: ReadonlySet<string>;
  /** Those the merge found no place for, and why. */
  lost: ReadonlyMap<string, string>;
  /** The one the others are lined up on; null where there is none. */
  reference: string | null;
  onToggle: (id: string) => void;
}) {
  const t = useT();
  return (
    <ul
      aria-label={t('Photos to merge')}
      className="m-0 flex shrink-0 scrollbar-thin list-none gap-2 overflow-x-auto p-1 pb-2 scrollbar-thumb-border scrollbar-track-transparent"
    >
      {shots.map(({ id, name, held }) => {
        const isIn = !out.has(id);
        const why = isIn ? lost.get(id) : undefined;
        const isOn = id === reference;
        const said = isOn ? t('the others are lined up on it') : why && t(why);
        const label = said ? `${name}, ${said}` : name;
        return (
          <li key={id} className="shrink-0">
            <button
              type="button"
              aria-pressed={isIn}
              aria-label={label}
              title={label}
              data-shot={id}
              data-lost={why ? '' : undefined}
              data-reference={isOn ? '' : undefined}
              onClick={() => onToggle(id)}
              className="relative block h-14 overflow-hidden rounded-md bg-muted outline-none after:absolute after:inset-0 after:rounded-md after:ring-inset focus-visible:after:ring-[3px] focus-visible:after:ring-ring data-lost:after:ring-2 data-lost:after:ring-warning data-reference:after:ring-2 data-reference:after:ring-brand focus-visible:after:ring-ring!"
              style={{ width: Math.max(44, (56 * held.width) / held.height) }}
            >
              <PageCanvas
                picture={thumbs.get(id) ?? null}
                className={cn(
                  'size-full object-cover',
                  (!isIn || why) && 'opacity-35',
                )}
              />
              <span
                aria-hidden
                className={cn(
                  'absolute right-1 bottom-1 grid size-4 place-items-center rounded-full bg-black/60 text-white',
                  isIn || 'invisible',
                )}
              >
                <CheckIcon className="size-3" />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
