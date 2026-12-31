'use client';

import type { PlacedPin } from '@photo/doc';
import {
  cn,
  follow,
  isTypingTarget,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import type { LiveBend } from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  canPaint,
  lookUnder,
  useRetouchOn,
} from '../../../shared/model/stage/aim';
import { setBending } from '../../../shared/model/tools/bending';
import { ARROWS } from '../../../shared/ui/key-cross';
import { overOf, PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import { bentBy, bentLayer, putBent } from '../model/bent';
import {
  type PinsHow,
  pickPin,
  pinMoved,
  pinsHowOf,
  pinsIn,
  pinTurned,
  shortTurn,
  strokesOfPins,
  usePickedPin,
  usePinsHow,
  withPin,
} from '../model/pins';

import {
  putShapePins,
  shapePins,
  shapePinsMode,
  useShapesUnder,
} from '../model/shapes-under';

/** A pin's turning handle is this far from it, in CSS px. */
const RING = 34;
/** A key turns it by so many degrees, with ⇧ by more. */
const TURN = { step: 1, far: 15 } as const;

/** The photo with pins put on it. */
export function PinsStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <OnWhat photo={photo} /> : null;
}

/** The shapes selected have pins of their own; the photo else. */
function OnWhat({ photo }: { photo: Photo }) {
  const ids = useShapesUnder(photo);
  return ids.length ? (
    <ShapePinning photo={photo} ids={ids} />
  ) : (
    <PhotoPinning photo={photo} />
  );
}

/** What the pins are on: they are seen, moved and kept through it. */
type Pinned = {
  pins: readonly PlacedPin[];
  how: PinsHow;
  /** Each turns what is round it, by its ring. */
  turns: boolean;
  /** Whether a pin can go on now; says why not. */
  can: () => boolean;
  /** Under the hand. */
  show: (next: PlacedPin[], label: string) => void;
  /** Done, one undo, or one for all of `key`. */
  put: (next: PlacedPin[], label: string, key?: string) => void;
};

function ShapePinning({
  photo,
  ids,
}: {
  photo: Photo;
  ids: readonly string[];
}) {
  const first = usePinsHow();
  const mode = shapePinsMode(photo, ids) ?? first.mode;
  const put = (next: PlacedPin[], label: string, key?: string) =>
    putShapePins(photo.id, ids, next, { mode, label, key });
  return (
    <Pinning
      photo={photo}
      on={{
        pins: shapePins(photo, ids),
        how: { mode, reach: 1 },
        turns: false,
        can: () => true,
        // An outline is drawn again as fast as the hand goes.
        show: put,
        put,
      }}
    />
  );
}

function PhotoPinning({ photo }: { photo: Photo }) {
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const on = useRetouchOn(photo);
  const step = bentLayer(photo, 'puppet', on);
  const first = usePinsHow();
  const how = pinsHowOf(step, first);
  const own = useMemo(() => pinsIn(step, frame), [step, frame]);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    void lookUnder(photoId);
  }, [photoId]);
  const bendOf = (all: readonly PlacedPin[]): LiveBend => ({
    kind: 'pins',
    pins: strokesOfPins(all, frame),
    mode: how.mode,
    reach: how.reach,
  });
  const { steps, groups } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what of the photo it is told by
  const rest = useMemo(
    () => bentBy(photo, step, on, bendOf(own)),
    [steps, groups, step, on.on, on.stepId, own, how.mode, how.reach],
  );
  useLayoutEffect(() => {
    if (!moving) setBending(photoId, rest);
  }, [photoId, moving, rest]);
  useLayoutEffect(() => () => setBending(photoId, null), [photoId]);

  const show = (next: PlacedPin[]) => {
    setMoving(true);
    setBending(photoId, { ...rest, bend: bendOf(next), hand: 'moves' });
  };
  const put = (next: PlacedPin[], label: string, key?: string) => {
    setMoving(false);
    if (!canPaint(photoId)) return;
    setBending(photoId, { ...rest, bend: bendOf(next), hand: 'rests' });
    putBent(
      photoId,
      'puppet',
      {
        pins: strokesOfPins(next, frame),
        ...(step ? {} : { mode: how.mode, reach: how.reach }),
      },
      label,
      key,
    );
  };
  return (
    <Pinning
      photo={photo}
      on={{
        pins: own,
        how,
        turns: true,
        can: () => canPaint(photoId),
        show,
        put,
      }}
      onEnd={() => setMoving(false)}
    />
  );
}

function Pinning({
  photo,
  on: { pins: own, how, turns, can, show: showOn, put },
  onEnd,
}: {
  photo: Photo;
  on: Pinned;
  onEnd?: () => void;
}) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const picked = usePickedPin((s) => s[photoId]);
  const finger = useFinger();
  const root = useRef<HTMLDivElement>(null);
  const [dragged, setDragged] = useState<PlacedPin[] | null>(null);
  const pins = dragged ?? own;
  const show = (next: PlacedPin[], label: string) => {
    setDragged(next);
    showOn(next, label);
  };

  const add = (at: XY): number => {
    const next = withPin(own, at, frame, how);
    put(next, 'Put a pin');
    pickPin(photoId, next.length - 1);
    return next.length - 1;
  };
  const remove = (index: number) => {
    put(
      own.filter((_, i) => i !== index),
      'Remove a pin',
    );
    pickPin(photoId, null);
  };

  /** Follows a drag of a pin, or of its turning handle. */
  const drag = (
    event: ReactPointerEvent,
    index: number,
    label: string,
    move: (e: PointerEvent, box: DOMRect) => PlacedPin[],
  ) => {
    const area = root.current;
    if (!area || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    pickPin(photoId, index);
    if (!can()) return;
    let next: PlacedPin[] | null = null;
    follow(event, {
      of: [],
      slop: 2,
      move: (e) => {
        next = move(e, area.getBoundingClientRect());
        show(next, label);
      },
      end: (done, moved) => {
        if (done && moved && next) put(next, label);
        setDragged(null);
        onEnd?.();
      },
    });
  };
  const onPin = (index: number) => (event: ReactPointerEvent) => {
    const press = { x: event.clientX, y: event.clientY };
    const { to } = own[index];
    drag(event, index, 'Move a pin', (e, box) =>
      pinMoved(own, index, {
        to: {
          x: to.x + (e.clientX - press.x) / box.width,
          y: to.y + (e.clientY - press.y) / box.height,
        },
      }),
    );
  };
  const onRing = (index: number) => (event: ReactPointerEvent) => {
    const { to, turn } = own[index];
    const angle = (e: { clientX: number; clientY: number }, box: DOMRect) =>
      (Math.atan2(
        e.clientY - (box.top + to.y * box.height),
        e.clientX - (box.left + to.x * box.width),
      ) *
        180) /
      Math.PI;
    const area = root.current?.getBoundingClientRect();
    if (!area) return;
    const from = angle(event, area);
    drag(event, index, 'Turn a pin', (e, box) => {
      const by = shortTurn(turn + angle(e, box) - from);
      const to = e.shiftKey ? Math.round(by / TURN.far) * TURN.far : by;
      return pinTurned(own, index, to, frame);
    });
  };

  const onKey = (index: number) => (event: ReactKeyboardEvent) => {
    const pin = own[index];
    if (!pin || isTypingTarget(event.target)) return;
    const box = root.current?.getBoundingClientRect();
    const way = ARROWS[event.key];
    const toward = event.key === ']' || event.key === '}' ? 1 : -1;
    const isTurn = turns && ['[', ']', '{', '}'].includes(event.key);
    const gone = event.key === 'Backspace' || event.key === 'Delete';
    if (!box || !(way || isTurn || gone)) return;
    event.preventDefault();
    event.stopPropagation();
    if (gone) {
      remove(index);
      return;
    }
    if (isTurn) {
      const by = toward * (event.shiftKey ? TURN.far : TURN.step);
      put(
        pinTurned(own, index, pin.turn + by, frame),
        'Turn a pin',
        `pin-turn:${index}`,
      );
      return;
    }
    if (!way) return;
    // A pixel of the screen, or one of the photo when that is larger.
    const by = event.shiftKey ? 10 : 1;
    put(
      pinMoved(own, index, {
        to: {
          x: pin.to.x + way.x * by * Math.max(1 / box.width, 1 / frame.width),
          y: pin.to.y + way.y * by * Math.max(1 / box.height, 1 / frame.height),
        },
      }),
      'Move a pin',
      `pin-move:${index}`,
    );
  };

  const share = ({ x, y }: XY) => ({ x: x / frame.width, y: y / frame.height });
  const inside = ({ x, y }: XY) => x >= 0 && y >= 0 && x <= 1 && y <= 1;
  const hit = finger ? 44 : 24;
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor="crosshair"
      onPress={(event) => {
        const at = share(overOf(event.currentTarget, frame, event).at);
        if (inside(at) && can()) add(at);
        else pickPin(photoId, null);
      }}
      onHover={() => {}}
      onEnter={(at) => {
        if (can()) add(share(at));
      }}
    >
      <div
        ref={root}
        data-pins
        className="pointer-events-none absolute inset-0 select-none"
      >
        {pins.map(({ to, turn }, index) => {
          const isPicked = picked === index;
          const at = { left: `${to.x * 100}%`, top: `${to.y * 100}%` };
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: a pin is told by its place among them
            <div key={index} className="contents">
              {isPicked && turns ? (
                <div
                  style={{ ...at, rotate: `${turn}deg` }}
                  className="absolute size-0"
                >
                  <span
                    aria-hidden="true"
                    style={{ width: 2 * RING, height: 2 * RING }}
                    className="absolute block -translate-1/2 rounded-full border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.4),inset_0_0_0_1px_rgb(0_0_0/0.4)]"
                  />
                  <button
                    type="button"
                    data-pin-turn
                    aria-label={t('Turn this pin. [ and ] turn it.')}
                    onPointerDown={onRing(index)}
                    onKeyDown={onKey(index)}
                    style={{ top: -RING, width: hit, height: hit }}
                    className="group pointer-events-auto absolute grid -translate-1/2 cursor-grab touch-none place-items-center outline-none"
                  >
                    <span
                      aria-hidden="true"
                      className="block size-3 rounded-full border border-black/40 bg-brand shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-ring"
                    />
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                data-pin={index}
                aria-pressed={isPicked}
                aria-label={
                  turns
                    ? t(
                        'Pin {number}. Arrow keys move it, [ and ] turn it, Delete takes it out.',
                        { number: index + 1 },
                      )
                    : t(
                        'Pin {number}. Arrow keys move it, Delete takes it out.',
                        { number: index + 1 },
                      )
                }
                aria-roledescription={t('pin')}
                onFocus={() => pickPin(photoId, index)}
                onPointerDown={onPin(index)}
                onKeyDown={onKey(index)}
                style={{ ...at, width: hit, height: hit }}
                className="group pointer-events-auto absolute grid -translate-1/2 cursor-move touch-none place-items-center outline-none"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'block size-3.5 rounded-full border-2 border-white bg-brand shadow-[0_0_0_1px_rgb(0_0_0/0.5)] group-focus-visible:ring-3 group-focus-visible:ring-ring',
                    isPicked && 'border-brand bg-white',
                  )}
                />
              </button>
            </div>
          );
        })}
      </div>
    </PhotoSurface>
  );
}
