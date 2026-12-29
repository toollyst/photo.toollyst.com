'use client';

import { usePhotoStore, useT } from '@photo/editor';

import { Says, Ways } from '../../../shared/ui/ways';
import { useBuildsOn } from '../model/parts';
import { frontOf } from '../model/run';
import { BUILD_WAYS, useBuildWay } from '../model/ways';

const BuildWays = () => (
  <Ways
    ways={BUILD_WAYS}
    now={useBuildWay((s) => s.way)}
    onPick={(way) => useBuildWay.setState({ way })}
  />
);

/** What it works on now. */
function On({ photoId }: { photoId: string }) {
  const t = useT();
  const way = useBuildWay((s) => s.way);
  const ids = useBuildsOn(photoId);
  const selected = usePhotoStore((s) => !!frontOf(s.photos[photoId]));
  return (
    <Says>
      {way === 'front'
        ? selected
          ? t('The layer selected comes in front.')
          : t('Select a layer first.')
        : ids
          ? t('On the {count} shapes selected.', { count: ids.length })
          : t('On every shape that shows.')}
    </Says>
  );
}

/** The shape builder's options: what it works on, and what the hand does there. */
export function BuildOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const way = useBuildWay((s) => s.way);
  const says = BUILD_WAYS.find((each) => each.way === way)?.says ?? '';
  return (
    <div className="grid grid-cols-1 gap-3">
      <On photoId={photoId} />
      <div
        role="toolbar"
        aria-label={t('What it does')}
        className="flex flex-wrap gap-1"
      >
        <BuildWays />
      </div>
      <Says>{t(says)}</Says>
    </div>
  );
}

/** The same in a phone's row. */
export const BuildRow = () => <BuildWays />;
