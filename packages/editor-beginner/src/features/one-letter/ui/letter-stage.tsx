'use client';

import {
  cn,
  follow,
  type ToolStageProps,
  usePhotoStore,
  useScreenRatio,
  useStageView,
  useT,
} from '@photo/editor';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useState,
} from 'react';

import { pictureUnder, pixelAt } from '../../../shared/lib/stage/drag-on-stage';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  letterUnder,
  ownOf,
  placeOfLetter,
  touch,
  useOneLetter,
  type XY,
} from '../../../shared/model/tools/one-letter';
import { useLetters, wordsOf } from '../../../shared/model/tools/typing';
import { ARROWS } from '../../../shared/ui/key-cross';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';

/** The turn's knob is so far over the letter, in CSS px. */
const OVER = 26;
const HAIR = 'fill-none [vector-effect:non-scaling-stroke]';
const KNOB =
  'absolute size-3 -translate-1/2 touch-none rounded-full border-2 border-white bg-brand shadow-float outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:-inset-2.5 pointer-coarse:after:-inset-4.5';

const closed = (points: readonly XY[]) =>
  `M${points.map(([x, y]) => `${x} ${y}`).join('L')}Z`;

/** Letters of the text selected, one at a time: pressed and moved, turned by the knob over it, made bigger by its corners. */
export function LetterStage({ photoId }: ToolStageProps) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const zoom = useStageView((s) => s.zooms[photoId]) ?? 1;
  const ratio = useScreenRatio();
  const picked = useOneLetter();
  const [hovered, setHovered] = useState<number | null>(null);
  const selection = photo?.selection;
  const step =
    selection?.kind === 'step'
      ? photo?.steps.find(({ id }) => id === selection.stepId)
      : undefined;
  const letters = useLetters(photo ?? NOTHING, step, frame);
  if (!photo || !step || !letters) return null;
  const letter =
    picked.stepId === step.id &&
    picked.letter !== null &&
    picked.letter < letters.length
      ? picked.letter
      : null;
  const pick = (index: number | null) =>
    useOneLetter.setState({ photoId, stepId: step.id, letter: index });
  const place = letter === null ? null : placeOfLetter(letters, step, letter);
  const lit =
    hovered === null || hovered === letter
      ? null
      : placeOfLetter(letters, step, hovered);

  /** Follows a press in the picture's pixels, each move added to the last. */
  const drag = (
    event: ReactPointerEvent<HTMLElement>,
    moved: (from: XY, to: XY) => Parameters<typeof touch>[3],
    of: number,
  ) => {
    const own = pictureUnder(event.currentTarget);
    const at = (e: { clientX: number; clientY: number }): XY => {
      const { x, y } = pixelAt(own.getBoundingClientRect(), frame, {
        x: e.clientX,
        y: e.clientY,
      });
      return [x, y];
    };
    let from = at(event);
    follow(event, {
      slop: 2,
      of: [step.id],
      live: true,
      move: (e) => {
        const to = at(e);
        touch(photo, step.id, of, moved(from, to));
        from = to;
      },
    });
  };
  const moveBy = (index: number) => (from: XY, to: XY) => {
    const own = placeOfLetter(letters, step, index);
    if (!own) return {};
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const { along, down, size } = own;
    const share = (way: XY) =>
      (100 * (dx * way[0] + dy * way[1])) / Math.hypot(...way) ** 2 / size;
    return { move: { x: share(along), y: -share(down) } };
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const { x, y } = pixelAt(
      pictureUnder(event.currentTarget).getBoundingClientRect(),
      frame,
      { x: event.clientX, y: event.clientY },
    );
    const index = letterUnder(letters, step, [x, y]);
    pick(index);
    if (index !== null) drag(event, moveBy(index), index);
  };
  const onHover = (over: Over | null) =>
    setHovered(
      over && !over.finger
        ? letterUnder(letters, step, [over.at.x, over.at.y])
        : null,
    );
  const words = Array.from(wordsOf(step));
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const arrow = ARROWS[event.key];
    const next = (from: number, by: number) => {
      let to = from + by;
      while (words[to] !== undefined && !words[to].trim()) to += by;
      return words[to] === undefined ? from : to;
    };
    if (event.key === 'Tab' && letter !== null) {
      const to = next(letter, event.shiftKey ? -1 : 1);
      // Past the last one, the keyboard goes on.
      if (to === letter) return;
      pick(to);
    } else if (event.key === 'Enter' && letter === null) pick(next(-1, 1));
    else if (arrow && letter !== null) {
      const by = event.shiftKey ? 10 : 1;
      if (event.altKey) {
        touch(
          photo,
          step.id,
          letter,
          arrow.x ? { rotate: -arrow.x * by } : { scale: 100 - arrow.y * by },
          `letter:${letter}`,
        );
      } else {
        touch(
          photo,
          step.id,
          letter,
          { move: { x: arrow.x * by, y: -arrow.y * by } },
          `letter:${letter}`,
        );
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const css = ([x, y]: XY) => ({
    left: `${(100 * x) / frame.width}%`,
    top: `${(100 * y) / frame.height}%`,
  });
  const turnAt = place?.over((OVER * ratio) / zoom);
  const angleOf = ([x, y]: XY) =>
    place ? Math.atan2(y - place.middle[1], x - place.middle[0]) : 0;
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={hovered === null ? 'default' : 'move'}
      onPress={onPress}
      onHover={onHover}
      onKeyDown={onKeyDown}
      words={{
        label: t('Letters of the text'),
        about: t(
          'Enter takes the first letter, Tab the next. The arrows move it, with Alt they turn it and change its size.',
        ),
      }}
    >
      <OnPicture frame={frame}>
        {lit ? (
          <path d={closed(lit.corners)} className={`${HAIR} stroke-brand/70`} />
        ) : null}
        {place ? (
          <g data-letter={letter}>
            <path
              d={closed(place.corners)}
              className={`${HAIR} stroke-white stroke-3`}
            />
            <path
              d={closed(place.corners)}
              className={`${HAIR} stroke-brand stroke-[1.5]`}
            />
          </g>
        ) : null}
      </OnPicture>
      {place && letter !== null && turnAt ? (
        <>
          {place.corners.map((corner, i) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: its four corners
              key={i}
              type="button"
              tabIndex={-1}
              data-letter-corner={i}
              aria-label={t('Size of the letter')}
              style={css(corner)}
              className={cn(
                KNOB,
                'rounded-sm',
                i % 2 ? 'cursor-nesw-resize' : 'cursor-nwse-resize',
              )}
              onPointerDown={(event) => {
                event.stopPropagation();
                const far = ([x, y]: XY) =>
                  Math.hypot(x - place.middle[0], y - place.middle[1]);
                drag(
                  event,
                  (from, to) => ({
                    scale:
                      (100 * Math.max(1, far(to))) / Math.max(1, far(from)),
                  }),
                  letter,
                );
              }}
            />
          ))}
          <button
            type="button"
            tabIndex={-1}
            data-letter-turn
            aria-label={t('Turn the letter')}
            style={css(turnAt)}
            className={cn(KNOB, 'cursor-grab')}
            onPointerDown={(event) => {
              event.stopPropagation();
              drag(
                event,
                (from, to) => ({
                  rotate: ((angleOf(from) - angleOf(to)) * 180) / Math.PI,
                }),
                letter,
              );
            }}
          />
          <span role="status" className="sr-only">
            {t('Letter {letter}, turned {angle}°, {scale}%', {
              letter: words[letter] ?? '',
              angle: Math.round(ownOf(step, letter).rotation),
              scale: Math.round(ownOf(step, letter).scale),
            })}
          </span>
        </>
      ) : null}
    </PhotoSurface>
  );
}

const NOTHING = { steps: [], groups: {} };
