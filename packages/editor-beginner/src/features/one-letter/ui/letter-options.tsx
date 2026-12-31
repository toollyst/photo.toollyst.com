'use client';

import { selectedThing } from '@photo/doc';
import { usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { RotateCcwIcon } from 'lucide-react';

import {
  ownOf,
  touch,
  untouch,
  useOneLetter,
} from '../../../shared/model/tools/one-letter';
import { wordsOf } from '../../../shared/model/tools/typing';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';

const tenth = (value: number) => Math.round(value * 10) / 10;

/** What the letter picked was given of its own, in numbers. */
export function LetterOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const { stepId, letter } = useOneLetter();
  const step = photo && selectedThing(photo);
  const char =
    step && step.id === stepId && letter !== null
      ? Array.from(wordsOf(step))[letter]
      : undefined;
  if (!photo || !step || letter === null || !char) {
    return (
      <Says>
        {t('Press a letter of the text, then drag it, turn it or resize it.')}
      </Says>
    );
  }
  const own = ownOf(step, letter);
  const put = (how: Parameters<typeof touch>[3]) =>
    touch(photo, step.id, letter, how, `letter:${letter}:value`);
  const share = { both: true, least: -1000, most: 1000, unit: '%' } as const;
  return (
    <div className="grid grid-cols-1 gap-1">
      <div className="flex items-center gap-2">
        <p className="m-0 min-w-0 flex-1 text-sm font-medium [overflow-wrap:anywhere]">
          {t('The letter “{letter}”', { letter: char })}
        </p>
        <Button
          variant="ghost"
          size="sm"
          disabled={
            !own.nudge &&
            !own.baselineShift &&
            !own.rotation &&
            own.scale === 100
          }
          onClick={() => untouch(photo, step.id, letter)}
          className="pointer-coarse:h-11"
        >
          <RotateCcwIcon className="size-4" />
          {t('As the rest')}
        </Button>
      </div>
      <ValueLine
        id="letter-along"
        name={t('Along the line')}
        value={tenth(own.nudge)}
        {...share}
        toSlider={(value) => value / 100}
        fromSlider={(place) => Math.round(place * 100)}
        onChange={(value) => put({ move: { x: value - own.nudge, y: 0 } })}
      />
      <ValueLine
        id="letter-up"
        name={t('Up')}
        value={tenth(own.baselineShift)}
        {...share}
        toSlider={(value) => value / 100}
        fromSlider={(place) => Math.round(place * 100)}
        onChange={(value) =>
          put({ move: { x: 0, y: value - own.baselineShift } })
        }
      />
      <ValueLine
        id="letter-turn"
        name={t('Turn', undefined, 'letter')}
        value={tenth(own.rotation)}
        unit="°"
        both
        least={-180}
        most={180}
        toSlider={(value) => value / 180}
        fromSlider={(place) => Math.round(place * 180)}
        onChange={(value) => put({ rotate: value - own.rotation })}
      />
      <ValueLine
        id="letter-size"
        name={t('Size')}
        value={tenth(own.scale)}
        unit="%"
        least={1}
        most={1000}
        toSlider={(value) => Math.log(value / 25) / Math.log(16)}
        fromSlider={(place) => Math.round(25 * 16 ** place)}
        onChange={(value) => put({ scale: (100 * value) / own.scale })}
      />
    </div>
  );
}
