'use client';

import { cn, useT } from '@photo/editor';
import { NumberInput } from '@photo/ui-fields';
import { ArrowLeftRightIcon } from 'lucide-react';
import type { MouseEvent } from 'react';

import { PAPERS, paperLike, paperOf, type Ratio, swapped } from '../lib/ratios';
import { BarChip, BarTile } from './glass';

/**
 * A shape picked with a mouse or a finger lets go of the keyboard, so the
 * Enter after it is the tool's Done, not the same shape pressed again.
 */
export const letGoOf = (event: MouseEvent<HTMLElement>) => {
  if (event.detail) event.currentTarget.blur();
};

/** Sheets of paper to crop to. The one it is on, pressed again, stays. */
export function PaperChips({
  ratio,
  like,
  onPick,
}: {
  ratio: Ratio | null;
  /** Which way a sheet lies when it is picked: as this does. */
  like: Ratio | null;
  onPick: (ratio: Ratio) => void;
}) {
  const now = ratio && paperOf(ratio);
  return PAPERS.map((paper) => (
    <BarChip
      key={paper.id}
      data-paper={paper.id}
      pressed={now?.id === paper.id}
      onClick={(event) => {
        letGoOf(event);
        if (now?.id !== paper.id) onPick(paperLike(paper, like));
      }}
      className="px-2 pointer-coarse:min-w-11"
    >
      {paper.name}
    </BarChip>
  ));
}

const NUMBER =
  'min-w-0 flex-1 [&>input]:pointer-coarse:h-11 [&>input]:disabled:opacity-50';

/** A shape in two numbers of one's own, and the button that turns it on its side. */
export function RatioFields({
  ratio,
  onChange,
  swaps = true,
  className,
}: {
  /** Null: it isn't known yet. */
  ratio: Ratio | null;
  onChange: (ratio: Ratio) => void;
  /** It has the button; not where another turns the shape. */
  swaps?: boolean;
  className?: string;
}) {
  const t = useT();
  const at = ratio ?? { width: 1, height: 1 };
  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      <NumberInput
        label={t('Width of the shape')}
        value={at.width}
        min={0.01}
        max={10000}
        onChange={(width) => onChange({ ...at, width })}
        className={NUMBER}
      />
      <span
        aria-hidden="true"
        className="shrink-0 text-xs text-muted-foreground"
      >
        :
      </span>
      <NumberInput
        label={t('Height of the shape')}
        value={at.height}
        min={0.01}
        max={10000}
        onChange={(height) => onChange({ ...at, height })}
        className={NUMBER}
      />
      {swaps ? (
        <BarTile
          label={t('Turn the shape on its side')}
          disabled={!ratio || ratio.width === ratio.height}
          onClick={() => ratio && onChange(swapped(ratio))}
          icon={<ArrowLeftRightIcon className="size-4" />}
          className="shrink-0 pointer-coarse:size-11"
        />
      ) : null}
    </div>
  );
}
