'use client';

import {
  FocusMarks,
  openFocus,
  type Photo,
  type PhotoFocus,
  useStageAids,
} from '@photo/editor';
import { useEffect, useState } from 'react';

/** Where the camera focused, on the photo as it is cropped and turned, while it is asked for. */
export function FocusOver({ photo }: { photo: Photo }) {
  const isOn = useStageAids((s) => s.focus);
  const { id, steps } = photo;
  const [found, setFound] = useState<{
    id: string;
    focus: PhotoFocus | null;
  } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a crop or a turn moves it
  useEffect(() => {
    if (!isOn) return;
    let isHere = true;
    void openFocus(id).then((focus) => {
      if (isHere) setFound({ id, focus });
    });
    return () => {
      isHere = false;
    };
  }, [isOn, id, steps]);
  return isOn && found?.id === id && found.focus ? (
    <FocusMarks {...found.focus} />
  ) : null;
}
