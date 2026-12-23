import { retryNotDrawn, translate, usePhotoStore } from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { useEffect, useRef } from 'react';

import { useSizesNotDrawn } from '../../../shared/lib/size-steps';

/**
 * Says when the photo's size or its framing couldn't be made, and why, with
 * Try again: they have no row in the layers to be marked. Once for each
 * reason, until it is tried again or made.
 */
export function useTellSizesNotDrawn(photoId: string) {
  const computing = usePhotoStore((s) => !!s.computing[photoId]);
  const missing = useSizesNotDrawn(photoId);
  const why = [...new Set(missing.map((each) => each.why))].join('\n');
  const said = useRef('');

  useEffect(() => {
    if (computing) return;
    const now = why && `${photoId}\n${why}`;
    if (now === said.current) return;
    said.current = now;
    if (!why) return;
    toast.add({
      type: 'error',
      title: translate('The photo couldn’t be made this size'),
      description: why
        .split('\n')
        .map((each) => translate(each))
        .join(' '),
      timeout: 10_000,
      actionProps: {
        children: translate('Try again'),
        onClick: () => {
          // Failing again, it is said again.
          said.current = '';
          retryNotDrawn(photoId);
        },
      },
    });
  }, [photoId, computing, why]);
}
