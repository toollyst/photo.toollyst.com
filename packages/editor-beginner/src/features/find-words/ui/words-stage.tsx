'use client';

import { showsThrough, type TextPlace } from '@photo/doc';
import {
  boxOn,
  isTypingTarget,
  type Photo,
  panStage,
  seenWay,
  stageTurn,
  type ToolStageProps,
  usePhotoStore,
  useScreenRatio,
  useStageView,
  useT,
} from '@photo/editor';
import type { Size } from '@photo/engine';
import { useLayoutEffect, useMemo, useState } from 'react';

import { pressAt } from '../../../shared/lib/stage/reach';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { lettersHere, useLetters } from '../../../shared/model/tools/typing';
import { useWords } from '../../../shared/model/words';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { goOn, useFound } from '../model/found';

type XY = readonly [number, number];

const HAIR = 'fill-none [vector-effect:non-scaling-stroke]';
/** A wave under a wrong word is so high and so long, in CSS px. */
const HIGH = 1.5;
const LONG = 5;
/** So near the edge of what is seen, a place is brought in, in CSS px. */
const EDGE = 48;

const outline = (shape: readonly XY[]) =>
  `M${shape.map(([x, y]) => `${x} ${y}`).join('L')}Z`;

/** A wave along the bottom of a row of letters. */
function wave(shape: readonly XY[], px: number) {
  // Along the top and back along the bottom.
  const under = shape.slice(shape.length / 2).reverse();
  return under
    .slice(1)
    .map((to, i) => {
      const from = under[i];
      const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
      const length = Math.hypot(dx, dy);
      if (!length) return '';
      const count = Math.max(1, Math.round(length / (LONG * px)));
      const [ux, uy] = [dx / count, dy / count];
      const [nx, ny] = [(-dy / length) * HIGH * px, (dx / length) * HIGH * px];
      return Array.from({ length: count }, (_, k) => {
        const [x, y] = [from[0] + ux * k, from[1] + uy * k];
        const side = k % 2 ? -1 : 1;
        return `${k ? '' : `M${x} ${y}`}Q${x + ux / 2 + 2 * side * nx} ${y + uy / 2 + 2 * side * ny} ${x + ux} ${y + uy}`;
      }).join('');
    })
    .join('');
}

/** What was found in one text, over the photo. */
function PlacesIn({
  photo,
  stepId,
  places,
  now,
  frame,
  px,
  wrong,
}: {
  photo: Photo;
  stepId: string;
  places: readonly TextPlace[];
  now: TextPlace | null;
  frame: Size;
  /** The photo's pixels in one of the screen's CSS px. */
  px: number;
  wrong: boolean;
}) {
  const step = photo.steps.find(({ id }) => id === stepId);
  // On a layer moved whole they show elsewhere than they are set.
  const letters = useLetters(
    photo,
    step && !showsThrough(photo, step) ? step : null,
    frame,
  );
  const [all, waves] = useMemo(() => {
    if (!letters) return ['', ''];
    const shapes = places.flatMap(({ start, end }) =>
      letters.shapes(start, end),
    );
    return wrong
      ? ['', shapes.map((shape) => wave(shape, px)).join('')]
      : [shapes.map(outline).join(''), ''];
  }, [letters, places, px, wrong]);
  const here =
    now?.stepId === stepId && letters
      ? letters.shapes(now.start, now.end).map(outline).join('')
      : '';
  return (
    <>
      {all ? <path data-words-found d={all} className="fill-brand/30" /> : null}
      {here ? (
        <>
          <path d={here} className={`${HAIR} stroke-white stroke-4`} />
          <path
            data-word-now
            d={here}
            className="fill-brand/30 stroke-2 stroke-brand [vector-effect:non-scaling-stroke]"
          />
        </>
      ) : null}
      {waves ? (
        <>
          <path d={waves} className={`${HAIR} stroke-white stroke-3`} />
          <path
            data-words-wrong
            d={waves}
            className={`${HAIR} stroke-destructive stroke-[1.5]`}
          />
        </>
      ) : null}
    </>
  );
}

/** Where the words found are on the photo; a press on one goes to it, Enter to the next. */
export function WordsStage({ photoId }: ToolStageProps) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const zoom = useStageView((s) => s.zooms[photoId]) ?? 1;
  const ratio = useScreenRatio();
  const { places, at } = useFound(photo);
  const wrong = useWords(({ way }) => way === 'spelling');
  const [over, setOver] = useState(false);
  const now = places[at] ?? null;
  const texts = useMemo(() => {
    const by = new Map<string, TextPlace[]>();
    for (const place of places) {
      const own = by.get(place.stepId);
      if (own) own.push(place);
      else by.set(place.stepId, [place]);
    }
    return [...by];
  }, [places]);

  // Off the stage, what the hand is at is brought to its middle.
  const place = now ? `${now.stepId}:${now.start}` : null;
  useLayoutEffect(() => {
    const mark = place ? document.querySelector('[data-word-now]') : null;
    const stage = mark?.closest('[data-stage]');
    if (!mark || !stage) return;
    const [own, room] = [mark, stage].map((each) => boxOn(each));
    const [x, y] = [own.x + own.width / 2, own.y + own.height / 2];
    if (
      x < room.left + EDGE ||
      x > room.right - EDGE ||
      y < room.top + EDGE ||
      y > room.bottom - EDGE
    ) {
      const way = seenWay(
        { x: room.x + room.width / 2 - x, y: room.y + room.height / 2 - y },
        stageTurn(),
      );
      panStage(photoId, way.x, way.y);
    }
  }, [photoId, place]);
  if (!photo) return null;

  /** What was found under a place of the photo, by its number; -1 for none. */
  const under = ({ at: { x, y } }: Pick<Over, 'at'>) => {
    for (const [stepId, own] of texts) {
      const step = photo.steps.find(({ id }) => id === stepId);
      const letter =
        step &&
        !showsThrough(photo, step) &&
        lettersHere(photo, step, frame)?.letterAt(x, y);
      if (typeof letter !== 'number') continue;
      const found = own.find(
        ({ start, end }) => start <= letter && letter < end,
      );
      if (found) return places.indexOf(found);
    }
    return -1;
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={over ? 'pointer' : 'default'}
      // The keyboard is in the field what is looked for is typed in.
      typed={() => isTypingTarget(document.activeElement)}
      onPress={(event) => {
        const found = under(pressAt(event, frame));
        if (found >= 0) useWords.setState({ at: found });
      }}
      onHover={(where) =>
        setOver(!!where && !where.finger && under(where) >= 0)
      }
      onKeyDown={(event) => {
        const by =
          event.key === 'Enter'
            ? event.shiftKey
              ? -1
              : 1
            : event.key === 'ArrowRight' || event.key === 'ArrowDown'
              ? 1
              : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
                ? -1
                : null;
        if (!by || !places.length) return;
        event.preventDefault();
        event.stopPropagation();
        goOn(places.length, at, by);
      }}
      words={{
        label: t('Words of the photo'),
        about: t('Enter goes to the next one found, with Shift to the last.'),
      }}
    >
      <OnPicture frame={frame}>
        {texts.map(([stepId, own]) => (
          <PlacesIn
            key={stepId}
            photo={photo}
            stepId={stepId}
            places={own}
            now={now}
            frame={frame}
            px={ratio / zoom}
            wrong={wrong}
          />
        ))}
      </OnPicture>
    </PhotoSurface>
  );
}
