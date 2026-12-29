'use client';

import { liveBlendOf, objectsOnPathOf } from '@photo/doc';
import { type Photo, useT } from '@photo/editor';
import type { ReactNode } from 'react';

import { BlendValues } from './blend-values';
import { OnPathValues } from './on-path-values';

function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section
      aria-label={name}
      className="grid grid-cols-1 gap-2 pr-6 pb-4 pointer-coarse:pr-11"
    >
      <h3 className="flex h-9 items-end pb-1 text-xs font-medium whitespace-nowrap">
        {name}
      </h3>
      {children}
    </section>
  );
}

/**
 * What a layer (or all that is picked: `ids`) is part of with others: a
 * blend, its ends and what is between them; or things kept on a line. It
 * is changed from any of them, and ended there.
 */
export function LaidTogether({
  photo,
  ids,
}: {
  photo: Photo;
  ids: readonly string[];
}) {
  const t = useT();
  const [first, ...rest] = ids;
  const blend = first ? liveBlendOf(photo, first) : undefined;
  const on = first ? objectsOnPathOf(photo, first) : undefined;
  return (
    <>
      {blend && rest.every((id) => liveBlendOf(photo, id) === blend) ? (
        <Part name={t('Blend')}>
          <BlendValues photo={photo} blend={blend} />
        </Part>
      ) : null}
      {on && rest.every((id) => objectsOnPathOf(photo, id) === on) ? (
        <Part name={t('On a line')}>
          <OnPathValues photo={photo} on={on} />
        </Part>
      ) : null}
    </>
  );
}
