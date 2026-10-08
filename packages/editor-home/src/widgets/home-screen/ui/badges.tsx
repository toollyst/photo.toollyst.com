'use client';

import { AiMark } from '@photo/ai-scene';
import { useT } from '@photo/editor';
import { SlidersHorizontalIcon } from 'lucide-react';

/** How a sample was made: "Made with AI" (the mark) or "Edited by hand". */
export function MadeBadge({ made }: { made: 'ai' | 'hand' }) {
  const t = useT();
  return made === 'ai' ? (
    <>
      <AiMark dot={4} />
      {t('Made with AI')}
    </>
  ) : (
    <>
      <SlidersHorizontalIcon aria-hidden className="size-[11px]" />
      {t('Edited by hand')}
    </>
  );
}
