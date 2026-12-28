'use client';

import {
  changeTogether,
  usePhotoStore,
  useT,
  useTogether,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { HelpTip } from '@photo/ui-fields';
import { Link2Icon } from 'lucide-react';

/** That a change goes to every open photo, over the stage for as long as it does, with the way to end it. */
export function TogetherPill() {
  const t = useT();
  const together = useTogether();
  const count = usePhotoStore((s) => s.tabs.length);
  if (!together) return null;
  return (
    <div
      data-together
      className="flex items-center gap-1.5 rounded-full bg-glass py-1 pr-1 pl-3 text-xs whitespace-nowrap text-foreground shadow-lg ring-1 ring-border backdrop-blur-xl"
    >
      <Link2Icon aria-hidden className="size-3.5 text-brand" />
      <span role="status">
        {t('Changes go to all {count} photos', { count })}
      </span>
      <HelpTip label={t('What changes together')}>
        {t('The crop, retouching and layers stay each photo’s own.')}
      </HelpTip>
      <Button
        variant="ghost"
        size="sm"
        className="h-6 rounded-full px-2.5 text-xs pointer-coarse:h-11"
        onClick={() => changeTogether(false)}
      >
        {t('Stop')}
      </Button>
    </div>
  );
}
