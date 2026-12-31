'use client';

import { LAYER_MARKS, type LayerMark } from '@photo/doc';
import { cn, msg, useT } from '@photo/editor';
import { XIcon } from 'lucide-react';

/** The colors a layer's row is marked with: Photoshop's, by their names. */
export const MARKS: Record<LayerMark, { name: string; paint: string }> = {
  red: { name: msg('Red'), paint: 'bg-mark-red' },
  orange: { name: msg('Orange'), paint: 'bg-mark-orange' },
  yellow: { name: msg('Yellow'), paint: 'bg-mark-yellow' },
  green: { name: msg('Green'), paint: 'bg-mark-green' },
  blue: { name: msg('Blue'), paint: 'bg-mark-blue' },
  violet: { name: msg('Violet'), paint: 'bg-mark-violet' },
  gray: { name: msg('Gray'), paint: 'bg-mark-gray' },
};

/** The seven to pick from, and none of them. */
export function MarkPicker({
  value,
  onPick,
  none = true,
  className,
}: {
  value: readonly LayerMark[];
  onPick: (mark: LayerMark | null) => void;
  /** Whether it can be taken off here. */
  none?: boolean;
  className?: string;
}) {
  const t = useT();
  return (
    <fieldset
      aria-label={t('Color in the list')}
      className={cn('m-0 flex min-w-0 border-0 p-0', className)}
    >
      {LAYER_MARKS.map((mark) => (
        <button
          key={mark}
          type="button"
          data-mark={mark}
          aria-label={t(MARKS[mark].name)}
          title={t(MARKS[mark].name)}
          aria-pressed={value.includes(mark)}
          onClick={() => onPick(mark)}
          className="grid size-6 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
        >
          <span
            className={cn(
              'size-3.5 rounded-full pointer-coarse:size-6',
              MARKS[mark].paint,
              value.includes(mark) &&
                'shadow-[0_0_0_2px_var(--popover),0_0_0_3.5px_var(--foreground)]',
            )}
          />
        </button>
      ))}
      {none ? (
        <button
          type="button"
          aria-label={t('No color')}
          title={t('No color')}
          onClick={() => onPick(null)}
          className="grid size-6 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
        >
          <XIcon className="size-3.5 pointer-coarse:size-5" />
        </button>
      ) : null}
    </fieldset>
  );
}
