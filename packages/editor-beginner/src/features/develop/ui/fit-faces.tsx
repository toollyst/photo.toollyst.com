import { LENS_TOOL, ownStep } from '@photo/doc';
import { usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Spinner } from '@photo/ui/components/spinner';
import { ScanFaceIcon } from 'lucide-react';

import { fitFaces, useFitting } from '../model/fit-faces';

/** Under Edge stretch: it set by the faces in the photo, and what they said. */
export function FitFaces({ photoId }: { photoId: string }) {
  const t = useT();
  const now = useFitting((s) => (s.now?.photoId === photoId ? s.now : null));
  const lens = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return photo && ownStep(photo, LENS_TOOL);
  });
  const looking = now?.said === null;
  const said = now && now.of === lens ? now.said : null;
  return (
    <div className="grid grid-cols-1 justify-items-start gap-2">
      <Button
        size="sm"
        variant="outline"
        aria-busy={looking}
        title={t('Takes back as much as the faces near the edges need')}
        onClick={() => void fitFaces(photoId)}
        className="h-8 px-2.5 text-xs pointer-coarse:h-11"
      >
        {looking ? (
          <Spinner aria-hidden className="motion-reduce:animate-none" />
        ) : (
          <ScanFaceIcon />
        )}
        {t('Fit to faces')}
      </Button>
      <p
        role="status"
        data-fitted
        className={
          said
            ? 'm-0 text-xs text-muted-foreground [overflow-wrap:anywhere]'
            : 'sr-only'
        }
      >
        {said
          ? t(said)
          : said === ''
            ? t('The edges are fitted to the faces.')
            : null}
      </p>
    </div>
  );
}
