'use client';

import {
  dropRecording,
  finishRecording,
  useActionRecording,
  usePhotoStore,
  useRecordedCount,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';

const BUTTON = 'h-6 rounded-full px-2.5 text-xs pointer-coarse:h-11';

/** That what is done to a photo is being recorded, and how much so far; over the stage until it ends, whichever photo is on it. */
export function RecordingPill() {
  const t = useT();
  const photoId = useActionRecording((s) => s.recording?.photoId);
  const isOpen = usePhotoStore((s) => !!photoId && !!s.photos[photoId]);
  const count = useRecordedCount();
  if (!photoId || !isOpen) return null;
  return (
    <div
      data-recording
      className="flex items-center gap-1.5 rounded-full bg-glass py-1 pr-1 pl-3 text-xs whitespace-nowrap text-foreground shadow-lg ring-1 ring-border backdrop-blur-xl"
    >
      <span aria-hidden className="size-2 rounded-full bg-destructive" />
      <span role="status" className="tabular-nums">
        {count === 1
          ? t('Recording · 1 step')
          : t('Recording · {count} steps', { count })}
      </span>
      <Button
        variant="ghost"
        size="sm"
        className={BUTTON}
        onClick={() => void finishRecording(photoId)}
      >
        {t('Finish')}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className={BUTTON}
        onClick={dropRecording}
      >
        {t('Discard')}
      </Button>
    </div>
  );
}
