'use client';

import { setTimeline, timelineOf } from '@photo/doc';
import { cn, type Photo, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { NumberInput } from '@photo/ui-fields';
import { Trash2Icon } from 'lucide-react';

import { mostTimes } from '../lib/snap';
import {
  editMotion,
  lengthOf,
  removeTimeline,
  useMotion,
} from '../model/motion';

const FPS = [12, 15, 24, 25, 30, 60];

/** How near the timeline is looked at, from all of it. */
export function Near({
  fit,
  scale,
  className,
}: {
  fit: number;
  scale: number;
  className?: string;
}) {
  const t = useT();
  return (
    <label
      className={cn(
        'shrink-0 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground',
        className,
      )}
    >
      {t('Zoom')}
      <input
        type="range"
        min={0}
        max={100}
        aria-label={t('How near the timeline is')}
        value={Math.round(
          (Math.log(scale / fit) / Math.log(mostTimes(fit))) * 100,
        )}
        onChange={(event) =>
          useMotion.setState({
            scale: fit * mostTimes(fit) ** (Number(event.target.value) / 100),
          })
        }
        className="w-24 accent-brand"
      />
    </label>
  );
}

/** How long it is and how many frames a second, and taking it away. */
export function Settings({
  photo,
  fit,
  scale,
}: {
  photo: Photo;
  fit: number;
  scale: number;
}) {
  const t = useT();
  const { duration, fps } = lengthOf(photo);
  const line =
    'flex items-center justify-between gap-3 whitespace-nowrap text-muted-foreground';
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 font-mono text-2xs tabular-nums pointer-coarse:h-11"
          />
        }
      >
        <span className="sr-only">{t('Timeline settings')}</span>
        {t('{seconds} s · {fps} fps', {
          seconds: Math.round(duration * 10) / 10,
          fps,
        })}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="top"
        aria-label={t('Timeline settings')}
        className="grid w-64 gap-2 p-3 text-xs"
      >
        <div className={line}>
          {t('Length')}
          <NumberInput
            label={t('How long it is')}
            unit="s"
            min={0.1}
            max={36_000}
            step={0.5}
            value={duration}
            onChange={(seconds) =>
              editMotion(photo.id, (now) =>
                setTimeline(now, { duration: seconds }),
              )
            }
            className="w-24"
          />
        </div>
        <div className={line}>
          {t('Frames a second')}
          <NativeSelect
            size="sm"
            aria-label={t('Frames a second')}
            value={String(fps)}
            onChange={(event) => {
              const next = Number(event.target.value);
              editMotion(photo.id, (now) => setTimeline(now, { fps: next }));
            }}
          >
            {FPS.map((each) => (
              <NativeSelectOption key={each} value={String(each)}>
                {each}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Near fit={fit} scale={scale} className="flex justify-between" />
        <Button
          variant="outline"
          size="sm"
          disabled={!timelineOf(photo)}
          onClick={() => removeTimeline(photo.id)}
          className="text-xs pointer-coarse:h-11"
        >
          <Trash2Icon aria-hidden />
          {t('Take the timeline off')}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
