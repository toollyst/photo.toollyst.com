'use client';

import {
  animationOf,
  moveFrame,
  setAnimation,
  setFrame,
  tweenFrames,
} from '@photo/doc';
import {
  cn,
  follow,
  frameKey,
  layerFrame,
  type Photo,
  paintFrame,
  usePicked,
  usePlayer,
  useT,
  watchTimeline,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { IconButton, NumberInput } from '@photo/ui-fields';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import { type PointerEvent, useEffect, useRef, useState } from 'react';

import { selectedLayers } from '../../../shared/model/layer-actions';
import {
  changeInFrame,
  frameAt,
  goToFrame,
  inFrame,
  putFrame,
  takeFrames,
  timeFrames,
} from '../model/frames';
import { editMotion, motionRows, topIds, useMotion } from '../model/motion';
import { MomentValues } from './moment-values';
import { MotionFrame } from './panel';
import { TOUCH, Transport } from './transport';

/** A frame's picture on its card, in px of the page. */
const TALL = 72;

/** A frame's own picture, once it is drawn. */
function Picture({
  photoId,
  index,
  wide,
}: {
  photoId: string;
  index: number;
  wide: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let last: string | undefined;
    const see = () => {
      const key = frameKey(index);
      if (!canvas.current || !key || key === last) return;
      last = key;
      paintFrame(canvas.current, index);
    };
    see();
    return watchTimeline(photoId, see);
  }, [photoId, index]);
  return (
    <canvas
      ref={canvas}
      width={wide * 2}
      height={TALL * 2}
      className="pointer-events-none block rounded-md bg-checker"
      style={{ width: wide, height: TALL }}
    />
  );
}

/** Frames between the one shown and the next, each a step of the way. */
function Between({ photo, index }: { photo: Photo; index: number }) {
  const t = useT();
  const [count, setCount] = useState(3);
  const frames = animationOf(photo)?.animation.frames ?? [];
  // After the last, on to the first: as it goes round.
  const next = index + 1 < frames.length ? index + 1 : null;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            disabled={next === null}
            className="shrink-0 text-xs pointer-coarse:h-11"
          />
        }
      >
        {t('Fill between')}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        aria-label={t('Fill between')}
        className="grid w-64 gap-3 p-3 text-xs"
      >
        <p className="m-0 text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Frames from this one to the next: what moves goes step by step, what comes or goes fades.',
          )}
        </p>
        <div className="flex items-center justify-between gap-3 whitespace-nowrap">
          {t('Frames')}
          <NumberInput
            label={t('How many frames between')}
            min={1}
            max={60}
            value={count}
            onChange={setCount}
            className="w-20"
          />
        </div>
        <Button
          size="sm"
          onClick={() => {
            if (next === null) return;
            editMotion(photo.id, (now) => {
              const edit = tweenFrames(now, index, next, count);
              return edit && { ...edit, result: undefined };
            });
          }}
        >
          {t('Fill in')}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The photo picture by picture, for a GIF: a card for each frame, in their
 * order. What is moved, hidden or faded while one is shown is so in that
 * frame alone.
 */
export function Frames({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const time = usePlayer((s) => s.time);
  const found = animationOf(photo)?.animation;
  const frames = found?.frames ?? [];
  const shown = found ? frameAt(photo, time) : 0;
  const chosen = useMotion((s) => s.frames);
  const picked = chosen.includes(shown) ? chosen : [shown];
  const { width, height } = layerFrame(photo);
  const wide = Math.round(Math.min(160, Math.max(36, (TALL * width) / height)));
  const duration = frames.reduce((all, { delay }) => all + delay, 0) / 1000;
  const [dropAt, setDropAt] = useState<number | null>(null);
  const cards = useRef<HTMLOListElement>(null);
  const held = usePicked((s) => (s.photoId === photo.id ? s.ids : null));
  const layers = topIds(
    photo,
    selectedLayers(photo, held?.length ? held : null),
  ).filter((id) => motionRows(photo).some((row) => row.id === id));
  const [only] = layers;
  const state = found && only ? inFrame(photo, shown, only) : null;

  // The one shown stays in sight.
  useEffect(() => {
    cards.current?.children[shown]?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
  }, [shown]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= frames.length) return;
    editMotion(photo.id, (now) => moveFrame(now, from, to));
    goToFrame(photo.id, to);
  };
  const press = (index: number) => (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    if (event.shiftKey) {
      const [a, b] = [Math.min(shown, index), Math.max(shown, index)];
      useMotion.setState({
        frames: Array.from({ length: b - a + 1 }, (_, i) => a + i),
      });
      return;
    }
    if (!picked.includes(index) || picked.length > 1 || index !== shown) {
      goToFrame(photo.id, index);
    }
    // A finger's drag scrolls the row; the arrows in the tools move a frame.
    if (event.pointerType === 'touch') return;
    let to = index;
    follow(event, {
      slop: 5,
      of: [],
      live: true,
      move: (pointer) => {
        const boxes = [...(cards.current?.children ?? [])].map((card) =>
          card.getBoundingClientRect(),
        );
        const past = boxes.filter(
          (box) => pointer.clientX > box.left + box.width / 2,
        ).length;
        setDropAt(past);
        to = past > index ? past - 1 : past;
      },
      end: (isDone, wasMoved) => {
        setDropAt(null);
        if (isDone && wasMoved) move(index, to);
      },
    });
  };
  const values = state
    ? [
        ...(['dx', 'dy'] as const).map((side) => ({
          name: side === 'dx' ? t('Across') : t('Down'),
          unit: '%',
          value: state[side] * 100,
          min: -200,
          max: 200,
          onChange: (to: number) =>
            changeInFrame(photo.id, shown, [{ id: only, [side]: to / 100 }]),
        })),
        {
          name: t('Opacity'),
          unit: '%',
          value: state.opacity,
          min: 0,
          max: 100,
          onChange: (to: number) =>
            changeInFrame(photo.id, shown, [{ id: only, opacity: to }]),
        },
      ]
    : [];

  return (
    <MotionFrame
      photo={photo}
      mode="frames"
      className={className}
      onDelete={() => {
        if (!frames.length) return false;
        takeFrames(photo.id, picked);
        return true;
      }}
      tools={
        <>
          <Transport duration={duration} />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => putFrame(photo.id, shown)}
            className="shrink-0 gap-1.5 text-xs pointer-coarse:h-11"
          >
            <PlusIcon aria-hidden />
            {t('Add a frame')}
          </Button>
          <Between photo={photo} index={shown} />
          <MomentValues values={values} />
          <IconButton
            label={
              state?.hidden ? t('Show in this frame') : t('Hide in this frame')
            }
            icon={state?.hidden ? <EyeOffIcon /> : <EyeIcon />}
            disabled={!state}
            onClick={() => {
              if (!state) return;
              changeInFrame(
                photo.id,
                shown,
                layers.map((id) => ({ id, hidden: !state.hidden })),
              );
            }}
            className={cn('shrink-0', TOUCH)}
          />
        </>
      }
      end={
        found ? (
          <>
            <span className="flex shrink-0 gap-0.5">
              <IconButton
                label={t('Earlier')}
                icon={<ArrowLeftIcon />}
                disabled={shown === 0}
                onClick={() => move(shown, shown - 1)}
                className={TOUCH}
              />
              <IconButton
                label={t('Later')}
                icon={<ArrowRightIcon />}
                disabled={shown === frames.length - 1}
                onClick={() => move(shown, shown + 1)}
                className={TOUCH}
              />
            </span>
            <div className="flex shrink-0 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground">
              {t('Plays')}
              <NumberInput
                label={t('Times it plays; 0 is forever')}
                unit="×"
                min={0}
                max={1000}
                value={found.loop}
                onChange={(loop) =>
                  editMotion(photo.id, (now) => setAnimation(now, { loop }))
                }
                className="w-18"
              />
            </div>
            <IconButton
              label={t('Take the frame off')}
              icon={<Trash2Icon />}
              onClick={() => takeFrames(photo.id, picked)}
              className={cn('shrink-0', TOUCH)}
            />
          </>
        ) : null
      }
    >
      <ol
        ref={cards}
        className="m-0 flex min-h-0 flex-1 list-none scrollbar-thin items-start gap-1 overflow-x-auto p-3 scrollbar-thumb-border scrollbar-track-transparent"
      >
        {frames.map((frame, index) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: a frame is its place
            key={index}
            className={cn(
              'relative grid shrink-0 justify-items-center gap-1 rounded-lg p-1',
              picked.includes(index) && 'bg-accent',
            )}
          >
            {dropAt === index ||
            (dropAt === index + 1 && index === frames.length - 1) ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute inset-y-0 w-0.5 rounded-full bg-brand',
                  dropAt === index ? '-left-[3px]' : '-right-[3px]',
                )}
              />
            ) : null}
            <button
              type="button"
              data-frame={index}
              data-plays
              aria-label={t('Frame {number} of {total}, {seconds} s', {
                number: index + 1,
                total: frames.length,
                seconds: frame.delay / 1000,
              })}
              aria-current={index === shown || undefined}
              aria-pressed={picked.includes(index)}
              onPointerDown={press(index)}
              onClick={(event) => {
                // A key's press; the pointer's went there as it came down.
                if (!event.detail) goToFrame(photo.id, index);
              }}
              onKeyDown={(event) => {
                const by =
                  event.key === 'ArrowRight'
                    ? 1
                    : event.key === 'ArrowLeft'
                      ? -1
                      : 0;
                const to = index + by;
                if (!by || to < 0 || to >= frames.length) return;
                event.preventDefault();
                event.stopPropagation();
                if (event.altKey) move(index, to);
                else goToFrame(photo.id, to);
                cards.current
                  ?.querySelector<HTMLElement>(`[data-frame="${to}"]`)
                  ?.focus();
              }}
              className={cn(
                'relative touch-pan-x rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring',
                index === shown && 'ring-2 ring-brand',
              )}
            >
              <Picture photoId={photo.id} index={index} wide={wide} />
              <span className="absolute bottom-0.5 left-0.5 rounded bg-glass px-1 font-mono text-2xs text-foreground">
                {index + 1}
              </span>
            </button>
            <NumberInput
              label={t('Seconds frame {number} shows', { number: index + 1 })}
              unit="s"
              min={0.02}
              max={60}
              step={0.05}
              value={frame.delay / 1000}
              onChange={(seconds) =>
                picked.includes(index) && picked.length > 1
                  ? timeFrames(photo.id, picked, seconds)
                  : editMotion(photo.id, (now) =>
                      setFrame(now, index, { delay: seconds * 1000 }),
                    )
              }
              className="w-18"
            />
          </li>
        ))}
        {frames.length ? null : (
          <li className="px-1 text-xs text-muted-foreground">
            <p className="m-0 [overflow-wrap:anywhere]">
              {t(
                'A picture after another, saved as a GIF. Add a frame, then move, hide or fade layers in it.',
              )}
            </p>
          </li>
        )}
      </ol>
    </MotionFrame>
  );
}
