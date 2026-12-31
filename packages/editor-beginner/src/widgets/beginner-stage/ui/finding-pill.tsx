'use client';

import {
  cn,
  putDown,
  stopFinding,
  THINGS,
  useDelayed,
  useFinding,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Spinner } from '@photo/ui/components/spinner';

import { useReading } from '../../../features/area-tools';

/**
 * What is being looked for in the photo, over the stage, with the way to
 * stop it; shown once it takes a while. Stopped, everything is as it was.
 */
export function FindingPill({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const finding = useFinding(({ now }) =>
    now?.photoId === photoId &&
    (now.stage === 'finding' || now.stage === 'waiting')
      ? now
      : null,
  );
  const reading = useReading(
    ({ now }) => now?.photoId === photoId && now.state === 'reading',
  );
  const slow = useDelayed(!!finding || reading);
  if (!slow) return null;
  return (
    <div
      data-finding={finding?.stage ?? 'reading'}
      className={cn(
        'flex items-center gap-2 rounded-full bg-glass py-1 pr-1 pl-3 text-xs whitespace-nowrap text-foreground shadow-lg ring-1 ring-border backdrop-blur-xl',
        className,
      )}
    >
      <Spinner aria-hidden className="size-3.5 motion-reduce:animate-none" />
      <span role="status">
        {finding
          ? finding.stage === 'waiting'
            ? t('Waiting for the last search to finish…')
            : finding.thing === 'hair' && finding.count
              ? t('Finding the hair… {done}%', { done: finding.count.done })
              : finding.count && finding.count.all > 1
                ? t('Finding their edges… {done} of {all}', finding.count)
                : t(THINGS[finding.thing].finding)
          : t('Reading the photo…')}
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="h-6 rounded-full px-2.5 text-xs pointer-coarse:h-11"
        // Only a tool in hand reads: put down, it reads no more.
        onClick={() => (finding ? stopFinding() : putDown(photoId))}
      >
        {t('Stop')}
      </Button>
    </div>
  );
}
