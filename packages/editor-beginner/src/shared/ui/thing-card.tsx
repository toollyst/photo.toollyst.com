'use client';

import {
  findAgain,
  getThing,
  itemsOf,
  stopFinding,
  THINGS,
  type Thing,
  useFinding,
  useT,
} from '@photo/editor';

import { FailedCard, ModelsCard } from './models-card';

/** Whether what was pressed waits for its models, or failed, on a photo. */
const useStuck = (photoId: string, things: readonly Thing[]) =>
  useFinding(({ now }) =>
    now?.photoId === photoId &&
    things.includes(now.thing) &&
    (now.stage === 'models' || now.stage === 'failed')
      ? now
      : null,
  );

/**
 * Under what was pressed to find something (`things`): its models, when
 * they are not on this device, or that it failed. Nothing else.
 */
export function ThingCard({
  photoId,
  things,
  without,
  className,
}: {
  photoId: string;
  things: readonly Thing[];
  /** What does it with no model. */
  without?: { name: string; onPress: () => void };
  className?: string;
}) {
  const t = useT();
  const stuck = useStuck(photoId, things);
  if (!stuck) return null;
  const { thing, stage } = stuck;
  return stage === 'failed' ? (
    <FailedCard
      words={t('It couldn’t be found on this device.')}
      onAgain={findAgain}
      onClose={stopFinding}
      className={className}
    />
  ) : (
    <ModelsCard
      items={itemsOf(thing)}
      words={THINGS[thing].model}
      onGet={() => void getThing(thing)}
      without={without}
      onStop={stopFinding}
      onClose={stopFinding}
      className={className}
    />
  );
}
