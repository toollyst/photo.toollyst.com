'use client';

import { SampleCard } from './sample-card';
import { SampleReplay } from './sample-replay';

/** Over the editor while a sample is open: its card, or its replay. */
export function SampleLayer({ photoId }: { photoId: string }) {
  return (
    <>
      <SampleCard photoId={photoId} />
      <SampleReplay photoId={photoId} />
    </>
  );
}
