'use client';

import { readCameraDataAgain, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Spinner } from '@photo/ui/components/spinner';

/**
 * That a RAW's camera data is on its way, in the place of the first slider
 * that waits for it: seconds, half a minute for some cameras. The rows are
 * as tall as they will be.
 */
export function RawReading() {
  const t = useT();
  return (
    <p
      role="status"
      className="absolute inset-x-0 -bottom-1 m-0 flex h-4 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground @max-[240px]:bottom-0 @max-[240px]:h-8"
    >
      <Spinner aria-hidden className="size-3.5 motion-reduce:animate-none" />
      {t('Reading the camera’s data…')}
    </p>
  );
}

/** Why a RAW's camera data isn't here, and another try. */
export function RawNote({
  photoId,
  why,
}: {
  photoId: string;
  why: 'file' | 'decoder';
}) {
  const t = useT();
  return (
    <div
      role="alert"
      className="mt-2 mr-6 mb-2 grid grid-cols-1 justify-items-start gap-2 rounded-lg bg-muted p-2 text-xs pointer-coarse:mr-11"
    >
      <p className="m-0 [overflow-wrap:anywhere]">
        {why === 'file'
          ? t(
              'The RAW file isn’t where it was, so its camera data can’t be read.',
            )
          : t(
              'The camera data couldn’t be read. Check your connection, then try again.',
            )}{' '}
        {t('Exposure, temperature and tint wait for it.')}
      </p>
      <Button
        size="sm"
        variant="outline"
        className="pointer-coarse:h-11"
        onClick={() => readCameraDataAgain(photoId)}
      >
        {t('Try again')}
      </Button>
    </div>
  );
}
