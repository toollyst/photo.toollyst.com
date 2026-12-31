'use client';

import {
  chained,
  detachSound,
  type MediaClip,
  setClipSound,
  setClipSpeed,
  setTrack,
  type TrackChange,
  timelineOf,
} from '@photo/doc';
import { type Photo, usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { NumberInput } from '@photo/ui-fields';
import type { ReactNode } from 'react';

import { SwitchLine } from '../../../shared/ui/switch-line';
import { pickClip } from '../model/clips';
import { editMotion } from '../model/motion';

const SPEEDS = [50, 100, 150, 200];

const Line = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-3 text-xs whitespace-nowrap text-muted-foreground">
    {name}
    {children}
  </div>
);

/** How clips play: how fast, how loud, and how they come and go; several are set to the same. */
export function ClipFields({
  photo,
  clips,
  onDetached,
}: {
  photo: Photo;
  clips: readonly MediaClip[];
  onDetached?: () => void;
}) {
  const t = useT();
  const [first] = clips;
  if (!first) return null;
  const each = (
    make: (
      now: Parameters<typeof setClipSpeed>[0],
      clip: MediaClip,
    ) => ReturnType<typeof setClipSpeed>,
    key?: string,
  ) =>
    editMotion(
      photo.id,
      (now) => {
        const edit = chained(
          now,
          clips.map((clip) => (at) => make(at, clip)),
        );
        return edit && clips.length > 1 ? { ...edit, label: 'Clip' } : edit;
      },
      key && `${key} ${clips.map(({ stepId }) => stepId).join()}`,
    );
  const speed = Math.round(first.speed * 100);
  const setSpeed = (to: number, key?: string) =>
    each((now, clip) => setClipSpeed(now, clip.stepId, to), key);
  const timeline = timelineOf(photo)?.timeline;
  const track = timeline?.tracks.find(({ id }) => id === first.id);
  const fade = (
    name: string,
    label: string,
    seconds: number | undefined,
    change: (seconds: number | null) => TrackChange,
    key: string,
  ) => (
    <Line name={name}>
      <NumberInput
        label={label}
        unit="s"
        min={0}
        max={60}
        step={0.1}
        value={seconds ?? 0}
        onChange={(to) =>
          each((now, clip) => setTrack(now, clip.id, change(to || null)), key)
        }
        className="w-24"
      />
    </Line>
  );
  const detach = () => {
    const sound = usePhotoStore
      .getState()
      .edit(photo.id, (now) => detachSound(now, first.stepId));
    const now = usePhotoStore.getState().photos[photo.id];
    if (sound && now) pickClip(now, sound);
    onDetached?.();
  };
  return (
    <div className="grid gap-2">
      <Line name={t('Speed')}>
        <NumberInput
          label={t('How fast the clip plays')}
          unit="%"
          min={25}
          max={400}
          step={5}
          value={speed}
          onChange={(to) => setSpeed(to, 'clip-speed')}
          className="w-24"
        />
      </Line>
      <div className="grid grid-cols-4 gap-1">
        {SPEEDS.map((to) => (
          <Button
            key={to}
            variant="outline"
            size="sm"
            aria-pressed={speed === to}
            onClick={() => setSpeed(to)}
            className="text-xs tabular-nums aria-pressed:bg-accent pointer-coarse:h-11"
          >
            {to / 100}×
          </Button>
        ))}
      </div>
      <SwitchLine
        name={t('Voices as high as they were')}
        checked={clips.every(({ keepsPitch }) => keepsPitch)}
        onChange={(keepsPitch) =>
          each((now, clip) => setClipSound(now, clip.stepId, { keepsPitch }))
        }
        className="text-muted-foreground"
      />
      <Line name={t('Volume')}>
        <NumberInput
          label={t('How loud the clip is')}
          unit="%"
          min={0}
          max={200}
          step={5}
          value={first.volume}
          onChange={(volume) =>
            each(
              (now, clip) => setClipSound(now, clip.stepId, { volume }),
              'clip-volume',
            )
          }
          className="w-24"
        />
      </Line>
      {timeline ? (
        <>
          {fade(
            t('Fade in'),
            t('Seconds it fades in'),
            track?.fadeIn,
            (fadeIn) => ({ fadeIn }),
            'clip-fade-in',
          )}
          {fade(
            t('Fade out'),
            t('Seconds it fades out'),
            track?.fadeOut,
            (fadeOut) => ({ fadeOut }),
            'clip-fade-out',
          )}
          {first.kind === 'video' ? (
            <Button
              variant="outline"
              size="sm"
              disabled={
                clips.length > 1 || detachSound(photo, first.stepId) === null
              }
              onClick={detach}
              className="text-xs pointer-coarse:h-11"
            >
              {t('Put its sound apart')}
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
