import {
  missingFonts,
  type Photo,
  translate,
  usePhotoStore,
} from '@photo/editor';
import { localFontName } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { useEffect, useState } from 'react';

import { openWords } from '../../../shared/model/words';

/** The fonts of a photo's texts this device hasn't, as they change. */
export function useMissingFonts(photo: Photo): readonly string[] {
  const [missing, setMissing] = useState<readonly string[]>([]);
  const { steps } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what its texts are set in is in its steps
  useEffect(() => {
    let wanted = true;
    void missingFonts(photo).then((fonts) => {
      if (wanted) setMissing(fonts);
    });
    return () => {
      wanted = false;
    };
  }, [steps]);
  return missing;
}

/** Photos it was said of in this window: once is enough. */
const said = new Set<string>();

/** Says once which fonts a photo came with that aren't here, and where others are picked. */
export function useSayMissing(photoId: string) {
  useEffect(() => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo || said.has(photoId)) return;
    said.add(photoId);
    void missingFonts(photo).then((fonts) => {
      if (!fonts.length) return;
      const names = fonts.map(localFontName).join(', ');
      toast.add({
        title:
          fonts.length === 1
            ? translate('A font of this photo isn’t on this device')
            : translate('{count} fonts of this photo aren’t on this device', {
                count: fonts.length,
              }),
        description: names,
        type: 'warning',
        actionProps: {
          children: translate('Pick others'),
          onClick: () => openWords(photoId, 'fonts'),
        },
      });
    });
  }, [photoId]);
}
