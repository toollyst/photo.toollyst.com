'use client';

import { AiMark } from '@photo/ai-scene';
import {
  canMakeOne,
  makeOneWithMyPhoto,
  pauseReplay,
  playReplay,
  projectMaking,
  startReplay,
  useReplayStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Card } from '@photo/ui/components/card';
import { PauseIcon, PlayIcon, SlidersHorizontalIcon } from 'lucide-react';

import { putOnMyPhoto } from '../lib/put-on-my-photo';

/**
 * A sample's card beside the editor (19, 21): how it was made, made with AI
 * (its request, Watch how it was made, Make one with my photo) or by hand
 * (Play the steps, Use these on my photo). A hand-made sample replays in
 * place, the card saying which step shows. On a phone it stays out of the
 * way of the hand: a short card along the top, its buttons side by side.
 */
export function SampleCard({ photoId }: { photoId: string }) {
  const t = useT();
  const watching = useReplayStore((s) => s.photoId === photoId);
  const playing = useReplayStore((s) => s.playing);
  const at = useReplayStore((s) => s.at);
  const making = projectMaking(photoId);
  if (!making?.steps.length) return null;
  const count = making.steps.length;
  const ai = making.by === 'ai';
  // A sample made with AI replays over the editor, in place of this card.
  if (ai && watching) return null;

  return (
    <Card
      size="sm"
      aria-label={t('Sample')}
      className="absolute top-4 right-4 z-20 w-[280px] gap-3 rounded-2xl bg-glass px-4 shadow-xl backdrop-blur max-sm:inset-x-3 max-sm:top-3 max-sm:w-auto max-sm:gap-2.5"
    >
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-brand"
        >
          {ai ? <AiMark /> : <SlidersHorizontalIcon className="size-3.5" />}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium whitespace-nowrap">
            {ai ? t('Sample · made with AI') : t('Sample · edited by hand')}
          </span>
          <span className="text-xs whitespace-nowrap text-muted-foreground">
            {watching
              ? t('After step {step} of {count}', { step: at + 1, count })
              : ai
                ? count === 1
                  ? t('One prompt · 1 step')
                  : t('One prompt · {count} steps', { count })
                : count === 1
                  ? t('1 step · press a layer to see it then')
                  : t('{count} steps · press a layer to see it then', {
                      count,
                    })}
          </span>
        </div>
      </div>
      {ai && making.asked ? (
        <p className="m-0 leading-normal text-muted-foreground [overflow-wrap:anywhere] max-sm:hidden">
          “{making.asked}”
        </p>
      ) : null}
      <div className="flex flex-col gap-1.5 max-sm:flex-row max-sm:flex-wrap max-sm:[&>*]:flex-1">
        {ai ? (
          <Button variant="outline" onClick={() => startReplay(photoId)}>
            <PlayIcon data-icon="inline-start" />
            {t('Watch how it was made')}
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={() =>
              !watching
                ? startReplay(photoId)
                : playing
                  ? pauseReplay()
                  : playReplay()
            }
          >
            {watching && playing ? (
              <PauseIcon data-icon="inline-start" />
            ) : (
              <PlayIcon data-icon="inline-start" />
            )}
            {watching && playing ? t('Pause') : t('Play the steps')}
          </Button>
        )}
        {ai ? (
          canMakeOne() ? (
            <Button onClick={makeOneWithMyPhoto}>
              {t('Make one with my photo')}
            </Button>
          ) : null
        ) : (
          <Button onClick={() => void putOnMyPhoto(photoId)}>
            {t('Use these on my photo')}
          </Button>
        )}
      </div>
      <p className="m-0 text-xs leading-normal text-faint max-sm:hidden">
        {ai
          ? t(
              'Everything here is a layer. Change anything; the sample itself stays as it was.',
            )
          : t(
              'The look and the text come along. The crop is set again for each photo.',
            )}
      </p>
    </Card>
  );
}
