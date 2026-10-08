'use client';

import { useT } from '@photo/editor';
import { SlidersHorizontalIcon } from 'lucide-react';

const MARK = ['bg-mark-1', 'bg-mark-2', 'bg-mark-3', 'bg-mark-4'];

/** The AI's mark: its four dots. */
export function AiMark() {
  return (
    <span aria-hidden className="grid grid-cols-[repeat(2,4px)] gap-0.5">
      {MARK.map((color) => (
        <span key={color} className={`size-1 rounded-full ${color}`} />
      ))}
    </span>
  );
}

/** How a sample was made: "Made with AI" (the mark) or "Edited by hand". */
export function MadeBadge({ made }: { made: 'ai' | 'hand' }) {
  const t = useT();
  return made === 'ai' ? (
    <>
      <AiMark />
      {t('Made with AI')}
    </>
  ) : (
    <>
      <SlidersHorizontalIcon aria-hidden className="size-[11px]" />
      {t('Edited by hand')}
    </>
  );
}
