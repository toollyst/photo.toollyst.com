'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { Image } from '../host';
import { cn } from '../lib/utils';

/**
 * A picture over the stage that never shows half ready: a new address
 * loads and decodes unseen over the last picture, which stays until then.
 * Before the first is drawn nothing shows, so what is underneath does; the
 * checkerboard (for see-through pixels) lies only under a drawn picture.
 */
export function SettledPicture({
  url,
  alt,
  className,
}: {
  url: string;
  alt: string;
  /** The box it fills; positioned (`absolute inset-0` …). */
  className?: string;
}) {
  const [settled, setSettled] = useState<string | null>(null);
  const latest = useRef(url);
  useLayoutEffect(() => {
    latest.current = url;
  }, [url]);
  // The drawn one under the one coming, each keeping its element.
  const shown = settled && settled !== url ? [settled, url] : [url];
  return (
    <div className={className}>
      {settled ? (
        <div aria-hidden className="absolute inset-0 bg-checkerboard" />
      ) : null}
      {shown.map((each) => (
        <Image
          key={each}
          src={each}
          alt={each === url ? alt : ''}
          aria-hidden={each === url ? undefined : true}
          fill
          unoptimized
          onLoad={(event) => {
            const picture = event.currentTarget;
            void picture
              .decode()
              .catch(() => {})
              .then(() => {
                if (latest.current === each) setSettled(each);
              });
          }}
          className={cn('object-contain', each !== settled && 'opacity-0')}
        />
      ))}
    </div>
  );
}
