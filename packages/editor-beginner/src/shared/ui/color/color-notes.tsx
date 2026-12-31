'use client';

import { useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import { setOwn } from '../../model/own-values';

/** Why a color control does nothing, in its place or over it. */
const NOTE = 'm-0 text-xs text-muted-foreground [overflow-wrap:anywhere]';

/** Instead of the controls of a color the photo's Black & white leaves nothing. */
export function GrayedNote() {
  const t = useT();
  return (
    <p data-grayed className={NOTE}>
      {t('The photo is in black and white: there is no color to change here.')}
    </p>
  );
}

/** Over controls the photo's profile leaves no color, and the way to have it back. */
export function ColorlessNote({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <div
      data-colorless
      className="mb-3 grid grid-cols-1 justify-items-start gap-2 rounded-lg bg-muted p-2"
    >
      <p className={NOTE}>
        {t('The profile is black and white, so there is no color.')}
      </p>
      <Button
        size="sm"
        variant="outline"
        className="pointer-coarse:h-11"
        onClick={() => setOwn(photoId, 'layer:adjust', { profile: 'standard' })}
      >
        {t('Use the Standard profile')}
      </Button>
    </div>
  );
}
