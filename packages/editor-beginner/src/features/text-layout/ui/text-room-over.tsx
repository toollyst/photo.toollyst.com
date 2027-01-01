'use client';

import {
  removeTextBox,
  type Step,
  selectedThing,
  setTextBox,
} from '@photo/doc';
import {
  cn,
  follow,
  type Photo,
  TransformHandles,
  takeTool,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { boxToImage, type Placement, type Size, walkLine } from '@photo/engine';
import type { PointerEvent as ReactPointerEvent } from 'react';

import { pressAt } from '../../../shared/lib/stage/reach';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  fitText,
  lineOfText,
  NEXT_BOX,
  putRoom,
  shareAlong,
  textRoom,
  useTextBox,
} from '../../../shared/model/tools/text-room';
import {
  TEXT_TOOL,
  useLetters,
  useTyping,
} from '../../../shared/model/tools/typing';
import { ARROWS } from '../../../shared/ui/key-cross';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';

/** Where on the photo, as its place in the stage. */
const css = ({ x, y }: { x: number; y: number }, frame: Size) => ({
  left: `${(100 * x) / frame.width}%`,
  top: `${(100 * y) / frame.height}%`,
});

const KNOB =
  'pointer-events-auto absolute z-10 grid touch-none place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * The room of the text selected, over the photo: the boxes it runs on into,
 * each moved and sized by itself, how many of its letters found no room, and
 * on a line where it starts.
 */
export function TextRoomOver({ photo }: { photo: Photo }) {
  const step = selectedThing(photo);
  return step?.toolId === TEXT_TOOL ? <Room photo={photo} step={step} /> : null;
}

function Room({ photo, step }: { photo: Photo; step: Step }) {
  const frame = useFrame(photo.id);
  // Measured again when a font came.
  useLetters(photo, step, frame);
  const typing = useTyping(photo.id) !== null;
  const { boxes, on, hidden } = textRoom(photo, step, frame);
  if (on === 'line') {
    return <LineRoom photo={photo} step={step} frame={frame} hidden={hidden} />;
  }
  return boxes.length ? (
    <BoxRoom
      photo={photo}
      step={step}
      frame={frame}
      boxes={boxes}
      hidden={hidden}
      typing={typing}
    />
  ) : null;
}

/** Said beside where letters end that go on unseen: how many. */
function Left({
  hidden,
  label,
  onPress,
  at,
  frame,
}: {
  hidden: number;
  label: string;
  onPress: () => void;
  at: { x: number; y: number };
  frame: Size;
}) {
  // By the photo's right edge it is under it: a phone's screen ends there.
  const last = at.x > 0.9 * frame.width;
  return (
    <button
      type="button"
      data-text-left={hidden}
      aria-label={label}
      title={label}
      style={css(at, frame)}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={onPress}
      className={cn(
        KNOB,
        'stage-upright h-6 min-w-6 px-1.5 text-2xs font-semibold whitespace-nowrap tabular-nums shadow-float after:absolute after:-inset-1 pointer-coarse:h-8 pointer-coarse:min-w-8 pointer-coarse:after:-inset-1.5',
        last
          ? '-translate-x-full translate-y-3'
          : 'translate-x-3 -translate-y-1/2',
        hidden
          ? 'bg-destructive text-background'
          : 'border border-border bg-background text-foreground',
      )}
    >
      {hidden ? `+${hidden}` : '+'}
    </button>
  );
}

function BoxRoom({
  photo,
  step,
  frame,
  boxes,
  hidden,
  typing,
}: {
  photo: Photo;
  step: Step;
  frame: Size;
  boxes: readonly Placement[];
  hidden: number;
  /** Letters are pressed then, not boxes. */
  typing: boolean;
}) {
  const t = useT();
  const picked = useTextBox();
  const active = picked.stepId === step.id && !typing ? picked.index : 0;
  const store = usePhotoStore.getState();
  const corner = (box: Placement, x: number, y: number) => {
    const at = boxToImage({ x, y }, box, frame);
    return { x: at.x * frame.width, y: at.y * frame.height };
  };
  const last = boxes[boxes.length - 1];
  const joins = boxes
    .slice(1)
    .map((box, i) => {
      const [from, to] = [corner(boxes[i], 1, 1), corner(box, 0, 0)];
      return `M${from.x} ${from.y}L${to.x} ${to.y}`;
    })
    .join('');

  /** A box not in hand is taken, and moved by the same press. */
  const take = (event: ReactPointerEvent<HTMLElement>, index: number) => {
    event.stopPropagation();
    const { at, place, slop } = pressAt(event, frame);
    const box = boxes[index];
    useTextBox.setState({ stepId: step.id, index });
    follow(event, {
      slop,
      live: true,
      of: [step.id],
      move: (now) => {
        const to = place(now);
        const next = {
          ...box,
          x: box.x + (to.x - at.x) / frame.width,
          y: box.y + (to.y - at.y) / frame.height,
        };
        store.edit(photo.id, (doc) => setTextBox(doc, step.id, index, next));
      },
    });
  };

  return (
    <>
      <OnPicture frame={frame}>
        <path
          d={joins}
          className="fill-none stroke-white stroke-3 [vector-effect:non-scaling-stroke]"
        />
        <path
          data-text-joins
          d={joins}
          className="fill-none stroke-brand stroke-[1.5] [vector-effect:non-scaling-stroke]"
        />
      </OnPicture>
      {boxes.map((box, index) =>
        index === 0 ? null : (
          // biome-ignore lint/suspicious/noArrayIndexKey: its place in the text is which it is
          <div key={index} className="contents">
            <button
              type="button"
              data-text-box={index}
              aria-label={t('Text box {index}', { index: index + 1 })}
              aria-pressed={index === active}
              style={{
                ...css(
                  { x: box.x * frame.width, y: box.y * frame.height },
                  frame,
                ),
                width: `${100 * box.width}%`,
                height: `${100 * box.height}%`,
                rotate: `${box.rotation}deg`,
              }}
              onPointerDown={(event) => take(event, index)}
              onFocus={() => useTextBox.setState({ stepId: step.id, index })}
              onKeyDown={(event) => {
                const arrow = ARROWS[event.key];
                if (event.key === 'Delete' || event.key === 'Backspace') {
                  store.edit(photo.id, (doc) =>
                    removeTextBox(doc, step.id, index),
                  );
                  useTextBox.setState({ index: 0 });
                } else if (arrow) {
                  const by = event.shiftKey ? 10 : 1;
                  store.edit(photo.id, (doc) => {
                    const edit = setTextBox(doc, step.id, index, {
                      ...box,
                      x: box.x + (arrow.x * by) / frame.width,
                      y: box.y + (arrow.y * by) / frame.height,
                    });
                    return edit && { ...edit, key: `text-box:${index}` };
                  });
                } else return;
                event.preventDefault();
                event.stopPropagation();
              }}
              className={cn(
                'absolute cursor-move touch-none border border-brand/70 border-dashed bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring',
                typing ? 'pointer-events-none' : 'pointer-events-auto',
              )}
            >
              <span className="absolute bottom-full left-2 bg-brand px-1 text-2xs leading-4 text-brand-foreground">
                {index + 1}
              </span>
            </button>
            {index === active && !typing ? (
              <TransformHandles
                placement={box}
                image={frame}
                label={t('Text box {index}', { index: index + 1 })}
                onChange={(next) =>
                  store.edit(photo.id, (doc) =>
                    setTextBox(doc, step.id, index, next),
                  )
                }
              />
            ) : null}
          </div>
        ),
      )}
      {hidden || boxes.length > 1 ? (
        <Left
          hidden={hidden}
          label={
            hidden
              ? t('{count} letters have no room: draw the next box for them', {
                  count: hidden,
                })
              : t('Draw the next text box')
          }
          at={corner(last, 1, 1)}
          frame={frame}
          onPress={() => takeTool(photo.id, NEXT_BOX)}
        />
      ) : null}
    </>
  );
}

function LineRoom({
  photo,
  step,
  frame,
  hidden,
}: {
  photo: Photo;
  step: Step;
  frame: Size;
  hidden: number;
}) {
  const t = useT();
  const line = lineOfText(photo, step, frame);
  if (!line) return null;
  const walk = walkLine(line);
  const flip = step.values.pathFlip === true;
  const start = Number(step.values.pathStart ?? 0);
  const placeOf = (share: number) =>
    walk.at((walk.length * (flip ? 100 - share : share)) / 100);
  const put = (share: number, key?: string) =>
    putRoom(
      photo.id,
      step.id,
      {
        pathStart:
          Math.round(
            10 * Math.min(100, Math.max(0, flip ? 100 - share : share)),
          ) / 10,
      },
      key,
    );
  return (
    <>
      <button
        type="button"
        role="slider"
        data-text-start
        aria-label={t('Where the text starts on the line')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(start)}
        aria-valuetext={`${Math.round(start)}%`}
        style={css(placeOf(start), frame)}
        onPointerDown={(event) => {
          event.stopPropagation();
          const { place, slop } = pressAt(event, frame);
          follow(event, {
            slop,
            live: true,
            of: [step.id],
            move: (now) => put(shareAlong(line, place(now))),
          });
        }}
        onKeyDown={(event) => {
          const by = {
            ArrowRight: 1,
            ArrowUp: 1,
            ArrowLeft: -1,
            ArrowDown: -1,
          }[event.key];
          if (!by) return;
          event.preventDefault();
          event.stopPropagation();
          const to = start + by * (event.shiftKey ? 10 : 1);
          put(flip ? 100 - to : to, `text-start:${step.id}`);
        }}
        className={cn(
          KNOB,
          'size-7 -translate-1/2 cursor-grab pointer-coarse:size-11',
        )}
      >
        <span className="size-3.5 rounded-full border-2 border-white bg-brand shadow-float pointer-coarse:size-4.5" />
      </button>
      {hidden ? (
        <Left
          hidden={hidden}
          label={t('{count} letters don’t fit on the line: make the text fit', {
            count: hidden,
          })}
          at={placeOf(line.closed ? start : 100)}
          frame={frame}
          onPress={() => fitText(photo.id, step.id)}
        />
      ) : null}
    </>
  );
}
