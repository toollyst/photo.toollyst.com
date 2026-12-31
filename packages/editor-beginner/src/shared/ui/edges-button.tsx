'use client';

import { useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { ScanEyeIcon } from 'lucide-react';
import { useEffect } from 'react';

import { sameEdges, useEdgesShown } from '../model/stage/edges-view';

/**
 * Shows which edges Masking keeps the sharpening to, in the photo's place:
 * white is sharpened, black left alone. What ⌥ held in a drag shows, for a
 * finger and the keyboard. It goes off with what it stands beside.
 */
export function EdgesButton({
  photoId,
  laid = null,
}: {
  photoId: string;
  laid?: string | null;
}) {
  const t = useT();
  const mine = { photoId, laid };
  const on = useEdgesShown(({ of }) => sameEdges(of, mine));
  useEffect(
    () => () => {
      const { of } = useEdgesShown.getState();
      if (sameEdges(of, { photoId, laid }))
        useEdgesShown.setState({ of: null });
    },
    [photoId, laid],
  );
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={on}
      onClick={() => useEdgesShown.setState({ of: on ? null : mine })}
      className="h-7 rounded-lg px-2 text-xs aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:h-11"
    >
      <ScanEyeIcon className="size-3.5" />
      {t('Show the edges')}
    </Button>
  );
}
