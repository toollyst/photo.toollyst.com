'use client';

import type { PrintPhoto } from '@photo/doc';
import { useEffect, useState } from 'react';

import { readWorkThumb } from '../../../entities/work';
import type { PageView } from '../model/page-kinds';
import { share } from './page-slots';

/** A photo's small picture kept with its work, at once; nothing when it has none. */
function Small({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let made: string | null = null;
    let isAsked = true;
    readWorkThumb(id).then(
      (thumb) => {
        if (!thumb?.size || !isAsked) return;
        made = URL.createObjectURL(thumb);
        setUrl(made);
      },
      () => {},
    );
    return () => {
      isAsked = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return url ? (
    // biome-ignore lint/performance/noImgElement: a file of this device, as it is
    <img src={url} alt="" className="size-full object-cover" />
  ) : null;
}

/** A page as it is laid out, there before it is drawn: its paper, and each photo's small picture in its place. */
export function PageSketch({
  page,
  photos,
}: {
  page: PageView;
  photos: readonly PrintPhoto[];
}) {
  return (
    <div
      className="absolute inset-0 overflow-hidden"
      style={{ background: page.background }}
    >
      {page.slots.map((slot, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a slot is its place
          key={index}
          className="absolute overflow-hidden bg-muted"
          style={{
            left: share(slot.x, page.width),
            top: share(slot.y, page.height),
            width: share(slot.width, page.width),
            height: share(slot.height, page.height),
          }}
        >
          {photos[slot.photo] ? <Small id={photos[slot.photo].id} /> : null}
        </span>
      ))}
    </div>
  );
}
