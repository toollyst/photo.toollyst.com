'use client';

import { outlineOf, pathOnPicture } from '@photo/doc';
import {
  boxOn,
  flatAt,
  type ToolStageProps,
  useDocumentShown,
  usePhotoStore,
  useShownPicture,
  useStageView,
  useT,
} from '@photo/editor';
import { polylineOf } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { pathD } from '../../../shared/lib/path-svg';
import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import {
  dragOnStage,
  pictureUnder,
  pixelAt,
  type XY,
} from '../../../shared/lib/stage/drag-on-stage';
import { inkOver } from '../../../shared/lib/stage/ink-over';
import {
  betweenLetters,
  paragraphAt,
  wordAt,
} from '../../../shared/lib/typed-units';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { useLettersKept } from '../../../shared/model/letters-kept';
import { useTabs } from '../../../shared/model/tabs';
import { lineUnder } from '../../../shared/model/tools/photo-line';
import { startOn } from '../../../shared/model/tools/text-room';
import {
  canType,
  caretThen,
  hasLook,
  inkText,
  lettersHere,
  nextSize,
  pauseTyping,
  pickLetters,
  putText,
  startTyping,
  stopTyping,
  typingNow,
  useLetters,
  useTyping,
  wordsOf,
} from '../../../shared/model/tools/typing';
import {
  DrawnLine,
  LitLine,
  OnPicture,
} from '../../../shared/ui/stage/drawn-line';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { typeInMiddle } from '../model/start';
import { HiddenLetters } from './hidden-letters';
import { PickedEnds } from './picked-ends';
import { TabRuler } from './tab-ruler';
import { TypingField } from './typing-field';
import { TextUnder, TypingOver } from './typing-over';

/** A new text's letters on the screen, in CSS px. */
const TALL = 36;
/** So near its letters (CSS px) a press is on a text; while it is typed in, farther off too. */
const NEAR = 4;
const NEAR_TYPED = 28;
/** Presses so soon after one another, and so near, are one of two or three. */
const AGAIN_MS = 450;
const AGAIN_PX = 6;
/** Shorter than this, a press isn't a box. */
const LEAST = 4;

/**
 * Texts typed in on the photo: a press on one puts the caret there, one
 * beside them puts a new text, a drag a box its lines break in. What a press
 * would do shows before it: a line under the text it would type in.
 */
export function TextStage({ photoId }: ToolStageProps) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const shown = useDocumentShown(photoId);
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const picture = useShownPicture(photoId, true);
  const typing = useTyping(photoId);
  const tabs = useTabs((s) => s.on);
  const hidden = useLettersKept((s) => s.hidden);
  const over = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  /** The line a press would put a text on. */
  const [onLine, setOnLine] = useState<string | null>(null);
  const [box, setBox] = useState<{ from: XY; to: XY } | null>(null);
  const press = useRef({ at: 0, x: 0, y: 0, count: 0 });

  const step = photo?.steps.find(({ id }) => id === typing?.stepId);
  const letters = useLetters(photo ?? NOTHING, step, frame);
  // The caret goes with its letters: over the picture they are in, not ahead of it.
  const drawn = shown?.steps.find(({ id }) => id === step?.id);
  const then = drawn && drawn.values !== step?.values ? caretThen(drawn) : null;
  const behind = useLetters(
    shown ?? photo ?? NOTHING,
    then == null ? null : drawn,
    frame,
  );
  const lit = photo?.steps.find(({ id }) => id === hovered);
  const under = useLetters(photo ?? NOTHING, lit, frame);

  /** The text whose letters are within `near` pixels of a place, the top one first. */
  const textAt = ({ x, y }: XY, near: number) =>
    photo.steps.findLast(
      (each) =>
        canType(photo, each) &&
        (lettersHere(photo, each, frame)?.off(x, y) ?? near + 1) <= near,
    );

  /** A text's ink where nobody said one: what is seen on the photo in its box. */
  const seen = useRef(picture);
  useLayoutEffect(() => {
    seen.current = picture;
  });
  const ink = (box: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): { color?: string } => {
    // A hand's drag began with the picture there was then, gone by its end.
    const now = seen.current;
    return now?.width && !hasLook('color') ? { color: inkOver(now, box) } : {};
  };
  // The photo's own pixels may come after the text was put on it.
  const placement = step?.values.placement;
  const waits = !!typing?.made && !!picture?.width && !hasLook('color');
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each text
  useEffect(() => {
    if (!waits || !placement) return;
    const { color } = ink(asLongAs(placement as Box));
    if (color) inkText(color);
  }, [waits, typing?.stepId]);
  if (!photo) return null;
  const words = wordsOf(step);

  /** A new text where a press was, its letters' middle at the pointer, or in the box a drag drew. */
  const putAt = (from: XY, to: XY | null, px: number) => {
    const short = Math.min(frame.width, frame.height);
    const size = nextSize() ?? (TALL * px) / short;
    const tall = size * short;
    const left = to ? Math.min(from.x, to.x) : from.x;
    const top = to ? Math.min(from.y, to.y) : from.y - tall / 2;
    const placement = {
      x: left / frame.width,
      y: top / frame.height,
      width:
        Math.max(tall / 20, to ? Math.abs(to.x - from.x) : 0) / frame.width,
      height: Math.max(tall, to ? Math.abs(to.y - from.y) : 0) / frame.height,
      rotation: 0,
    };
    putText(photoId, {
      align: 'left',
      size: size * 100,
      fit: to ? 'wrap' : 'fill',
      ...ink(asLongAs(placement)),
      placement,
    });
  };

  /** A new text along the line of a path or a shape, from where it was pressed. */
  const putOn = (id: string, at: XY, px: number) => {
    const own = photo.steps.find((each) => each.id === id);
    const outline = own && outlineOf(own, frame);
    const line = pathOnPicture(photo, id, frame)?.flatMap(
      (subpath) => polylineOf(subpath) ?? [],
    )[0];
    if (!outline || !line) return;
    const share =
      nextSize() ?? (TALL * px) / Math.min(frame.width, frame.height);
    const half = (share * Math.min(frame.width, frame.height)) / 2;
    putText(photoId, {
      align: 'left',
      size: share * 100,
      path: structuredClone(outline.path),
      placement: structuredClone(outline.box),
      ...startOn(line, at),
      ...ink({
        x: (at.x - half) / frame.width,
        y: (at.y - 2 * half) / frame.height,
        width: (4 * half) / frame.width,
        height: (2 * half) / frame.height,
      }),
    });
  };

  /** Letters picked by a press and the drag after it: whole words from the second press, lines from the third. */
  const pick = (
    event: ReactPointerEvent<HTMLElement>,
    id: string,
    at: XY,
    count: number,
  ) => {
    const now = () => {
      const { photos } = usePhotoStore.getState();
      const own = photos[photoId]?.steps.find((each) => each.id === id);
      return own && photos[photoId]
        ? { own, letters: lettersHere(photos[photoId], own, frame) }
        : null;
    };
    const start = now();
    if (!start?.letters) return;
    const text = wordsOf(start.own);
    const spanAt = ({ x, y }: XY) => {
      const found = start.letters?.at(x, y) ?? { index: 0, before: false };
      const index = betweenLetters(text, found.index);
      if (count < 2) return { from: index, to: index, before: found.before };
      const on = start.letters?.letterAt(x, y) ?? index;
      const [from, to] = count === 2 ? wordAt(text, on) : paragraphAt(text, on);
      return { from, to, before: false };
    };
    const first = spanAt(at);
    const typed = typing?.stepId === id ? typing : null;
    const anchor =
      event.shiftKey && typed
        ? {
            from: typed.back ? typed.end : typed.start,
            to: typed.back ? typed.end : typed.start,
          }
        : first;
    const put = (to: ReturnType<typeof spanAt>) => {
      const back = to.from < anchor.from;
      return {
        start: Math.min(anchor.from, to.from),
        end: Math.max(anchor.to, to.to),
        back,
        before: to.before && anchor.from === to.to,
      };
    };
    if (typed) pickLetters(put(first));
    else startTyping(photoId, id, put(first));
    dragOnStage(event, {
      photoId,
      frame,
      slop: 0,
      move: ({ at }) => pickLetters(put(spanAt(at))),
      end: () => {},
    });
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const picture = boxOn(pictureUnder(event.currentTarget));
    const at = pixelAt(picture, frame, flatAt(event));
    const px = frame.width / picture.width;
    const finger = event.pointerType === 'touch';
    const last = press.current;
    const again =
      event.timeStamp - last.at < AGAIN_MS &&
      Math.hypot(flatAt(event).x - last.x, flatAt(event).y - last.y) < AGAIN_PX;
    const count = again ? (last.count % 3) + 1 : 1;
    press.current = {
      at: event.timeStamp,
      x: flatAt(event).x,
      y: flatAt(event).y,
      count,
    };
    setHovered(null);
    setOnLine(null);
    const near = (finger ? 3 : 1) * NEAR * px;
    if (typing && letters) {
      pauseTyping();
      if (letters.off(at.x, at.y) <= NEAR_TYPED * px) {
        return pick(event, typing.stepId, at, count);
      }
      const other = textAt(at, near);
      if (other) return pick(event, other.id, at, count);
      // Beside it, typing is over and nothing else is begun by mistake.
      stopTyping();
      return;
    }
    const other = event.altKey ? undefined : textAt(at, near);
    if (other) return pick(event, other.id, at, count);
    const line = event.altKey ? null : lineUnder(photoId, at, 2 * near);
    let to: XY | null = null;
    dragOnStage(event, {
      photoId,
      frame,
      slop: LEAST,
      move: (now) => {
        if (finger) {
          const r = 8 * px;
          showUnder(
            now,
            `M${now.at.x - r} ${now.at.y}h${2 * r}M${now.at.x} ${now.at.y - r}v${2 * r}`,
            frame,
          );
        }
        if (!now.dragged) return;
        to = now.at;
        setBox({ from: at, to });
      },
      end: (done) => {
        if (finger) fingerGone();
        setBox(null);
        if (!done) return;
        if (line && !to) putOn(line, at, px);
        else putAt(at, to, px);
      },
    });
  };

  const onHover = (now: Over | null) => {
    const free = !typing && now && !now.finger && !now.alt ? now : null;
    const text = free && textAt(free.at, NEAR * free.px);
    setHovered(text?.id ?? null);
    setOnLine(
      free && !text ? lineUnder(photoId, free.at, 2 * NEAR * free.px) : null,
    );
  };

  const back = typing?.back ?? false;
  const place = typing ? (back ? typing.start : typing.end) : 0;
  const caretOnScreen = () => {
    const own = over.current;
    const line = letters?.caret(place, typing?.before);
    if (!own || !line) return null;
    const area = boxOn(pictureUnder(own));
    const [a, b] = line.map(([x, y]) => [
      area.left + (x / frame.width) * area.width,
      area.top + (y / frame.height) * area.height,
    ]);
    return {
      x: Math.min(a[0], b[0]),
      y: Math.min(a[1], b[1]),
      height: Math.hypot(b[0] - a[0], b[1] - a[1]),
    };
  };
  const ahead = then != null && behind;
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={typing || hovered ? 'text' : crossCursor('M20 18h7M23.5 18v8')}
      onPress={onPress}
      onHover={onHover}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || typing) return;
        event.preventDefault();
        event.stopPropagation();
        typeInMiddle(photoId);
      }}
      tellsKeys
      typed={() => typingNow()?.photoId === photoId}
      words={{
        label: t('Type on the photo'),
        about: t(
          'Enter types in the text selected, or in a new one in the middle.',
        ),
      }}
    >
      <div ref={over} className="hidden" />
      {box ? (
        <OnPicture frame={frame}>
          <DrawnLine
            d={`M${box.from.x} ${box.from.y}H${box.to.x}V${box.to.y}H${box.from.x}Z`}
          />
        </OnPicture>
      ) : null}
      {under && !typing ? <TextUnder letters={under} frame={frame} /> : null}
      {onLine && !typing && !box ? (
        <OnPicture frame={frame}>
          <LitLine d={pathD(pathOnPicture(photo, onLine, frame) ?? [])} />
        </OnPicture>
      ) : null}
      {typing && step && letters ? (
        <>
          <TypingOver
            letters={ahead || letters}
            frame={frame}
            start={ahead ? then : typing.start}
            end={ahead ? then : typing.end}
            caret={ahead ? then : place}
            before={!ahead && typing.before}
            composing={typing.composing}
            styled={typing.styled}
          />
          {hidden ? (
            <HiddenLetters text={words} letters={letters} frame={frame} />
          ) : null}
          {tabs || words.includes('\t') ? (
            <TabRuler
              photo={photo}
              step={step}
              typing={typing}
              letters={letters}
              frame={frame}
            />
          ) : null}
          <PickedEnds
            photoId={photoId}
            typing={typing}
            letters={letters}
            frame={frame}
          />
        </>
      ) : null}
      {typing && step ? (
        <TypingField
          key={typing.stepId}
          typing={typing}
          text={words}
          letters={letters}
          vertical={step.values.orientation === 'vertical'}
          caret={caretOnScreen}
        />
      ) : null}
    </PhotoSurface>
  );
}

type Box = { x: number; y: number; width: number; height: number };
/** The room its words will take: a text just put there is a sliver. */
const asLongAs = (box: Box): Box => ({
  ...box,
  width: Math.min(1 - box.x, Math.max(box.width, 6 * box.height)),
});

const NOTHING = { steps: [], groups: {} };
