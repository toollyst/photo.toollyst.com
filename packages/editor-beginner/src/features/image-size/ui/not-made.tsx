'use client';

import { retryNotDrawn, usePhotoStore, useT } from '@photo/editor';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@photo/ui/components/alert';
import { Button } from '@photo/ui/components/button';
import { TriangleAlertIcon } from 'lucide-react';

import { useSizesNotDrawn } from '../../../shared/lib/size-steps';

/** Why the photo isn't the size set (or framed), and Try again. */
export function NotMade({ photoId }: { photoId: string }) {
  const t = useT();
  const missing = useSizesNotDrawn(photoId);
  const computing = usePhotoStore((s) => !!s.computing[photoId]);
  if (!missing.length) return null;
  return (
    <Alert>
      <TriangleAlertIcon />
      <AlertTitle>{t('The photo isn’t this size yet')}</AlertTitle>
      <AlertDescription className="grid gap-2">
        {missing.map(({ stepId, why }) => (
          <p key={stepId} className="m-0 [overflow-wrap:anywhere]">
            {t(why)}
          </p>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={computing}
          onClick={() => retryNotDrawn(photoId)}
          className="justify-self-start max-sm:h-11 pointer-coarse:h-11"
        >
          {t('Try again')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
