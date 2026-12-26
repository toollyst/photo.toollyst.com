'use client';

import { cn, toggleTool, useHeldTool, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { PencilRulerIcon } from 'lucide-react';

/** Takes up the tool that draws lines on the photo, or puts it down. */
export function DrawLinesButton({
  photoId,
  tool,
  className,
}: {
  photoId: string;
  tool: string;
  className?: string;
}) {
  const t = useT();
  return (
    <Button
      size="sm"
      variant="outline"
      aria-pressed={useHeldTool(photoId) === tool}
      onClick={() => toggleTool(photoId, tool)}
      className={cn(
        'h-8 px-2.5 text-xs pointer-coarse:h-11',
        // Over what an outline button has in the dark.
        'aria-pressed:border-brand aria-pressed:bg-brand/10 aria-pressed:text-brand',
        'dark:aria-pressed:border-brand dark:aria-pressed:bg-brand/10',
        className,
      )}
    >
      <PencilRulerIcon />
      {t('Draw lines')}
    </Button>
  );
}
