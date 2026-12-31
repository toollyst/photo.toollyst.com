'use client';

import type { BodySettings, FaceSettings } from '@photo/doc';
import {
  cn,
  follow,
  isTypingTarget,
  overBent,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useScreenRatio,
  useStageView,
  useT,
} from '@photo/editor';
import {
  apartOnScreen,
  bodyGoes,
  bodyHandles,
  bodyMoves,
  draggedTo,
  type FaceMeasures,
  faceHandles,
  faceParts,
  type LiveBend,
  mapFace,
  type Rect,
  type ShapeHandle,
  type Size,
} from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { atNow } from '../../../shared/model/stage/aim';
import { type Bending, setBending } from '../../../shared/model/tools/bending';
import { ARROWS } from '../../../shared/ui/key-cross';
import { overOf, PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import {
  letGo,
  lookFor,
  moveTo,
  type PeopleKind,
  type PeopleSettings,
  type Picked,
  PLAIN,
  pick,
  put,
  putAway,
  type Someone,
  settingsWith,
  usePeople,
} from '../model/people';
import { lineOf, usePart, WORDS, withSide } from '../model/people-parts';

/** Handles are this far apart at least, in CSS px: one for a mouse, and for a finger. */
const APART = { mouse: 22, finger: 44 } as const;
/** A key moves a setting by so much, with ⇧ by more. */
const KEY = { step: 1, far: 10 } as const;

type Handle = ShapeHandle;

export function FaceStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Reshaping photo={photo} kind="face" /> : null;
}

export function BodyStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Reshaping photo={photo} kind="body" /> : null;
}

const bendOf = (
  kind: PeopleKind,
  { points }: Someone,
  settings: PeopleSettings,
): LiveBend =>
  kind === 'face'
    ? { kind, points, shape: settings as FaceSettings }
    : { kind, points, shape: settings as BodySettings };

/** Where a place of someone goes with some settings. */
type Goes = (settings: PeopleSettings) => (p: XY) => XY;

const stays = (p: XY) => p;

function goesOf(
  kind: PeopleKind,
  { points }: Someone,
  face: FaceMeasures | null,
  frame: Size,
): Goes {
  if (kind === 'face') {
    return (settings) =>
      (face && mapFace(face, settings as FaceSettings)?.goes) ?? stays;
  }
  return (settings) => {
    const shape = settings as BodySettings;
    const moves = bodyMoves(points, shape, frame.width, frame.height);
    return (p) => bodyGoes(moves, p);
  };
}

/** The photo with whom a hand reshapes: those found, and the places the one picked is dragged by. */
function Reshaping({ photo, kind }: { photo: Photo; kind: PeopleKind }) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const { seen, found, moving, picked } = usePeople(photo, kind);

  // Found anew once the picture they are on is another.
  useEffect(() => {
    if (!seen) lookFor(photoId, kind);
  }, [photoId, kind, seen]);
  useEffect(() => () => putAway(photoId, kind), [photoId, kind]);
  useBent(photo, kind, picked, moving);

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor="default"
      onPress={(event) => {
        const { at } = overOf(event.currentTarget, frame, event);
        const on = whoAt(found, {
          x: at.x / frame.width,
          y: at.y / frame.height,
        });
        if (on !== null) pick(photoId, kind, on);
      }}
      onHover={() => {}}
      onEnter={(at) => {
        const on = whoAt(found, {
          x: at.x / frame.width,
          y: at.y / frame.height,
        });
        if (on !== null) pick(photoId, kind, on);
      }}
    >
      <div
        data-people={kind}
        className="pointer-events-none absolute inset-0 select-none"
      >
        {found.map((someone, index) =>
          found.length > 1 || index !== picked?.index ? (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: they are told by where they stand
              key={index}
              type="button"
              data-person={index}
              aria-pressed={index === picked?.index}
              aria-label={t(WORDS[kind].numbered, { number: index + 1 })}
              onClick={() => pick(photoId, kind, index)}
              style={placeOf(someone.box)}
              className={cn(
                'absolute appearance-none rounded-[40%] border border-white/80 bg-transparent shadow-[0_0_0_1px_rgb(0_0_0/0.35)] outline-none focus-visible:ring-3 focus-visible:ring-ring',
                index === picked?.index
                  ? 'border-transparent shadow-none'
                  : 'pointer-events-auto cursor-pointer hover:border-brand',
              )}
            />
          ) : null,
        )}
        {picked?.ready ? (
          <Handles
            photoId={photoId}
            kind={kind}
            picked={picked}
            frame={frame}
          />
        ) : null}
      </div>
    </PhotoSurface>
  );
}

const placeOf = ({ x, y, width, height }: Rect) => ({
  left: `${x * 100}%`,
  top: `${y * 100}%`,
  width: `${width * 100}%`,
  height: `${height * 100}%`,
});

/** Who is at a place, 0–1: of several, whose middle is nearest. */
function whoAt(found: readonly Someone[], at: XY): number | null {
  let [who, near]: [number | null, number] = [null, Number.POSITIVE_INFINITY];
  found.forEach(({ box }, index) => {
    const x = (at.x - box.x - box.width / 2) / box.width;
    const y = (at.y - box.y - box.height / 2) / box.height;
    const far = Math.hypot(x, y);
    if (Math.abs(x) <= 0.6 && Math.abs(y) <= 0.6 && far < near) {
      [who, near] = [index, far];
    }
  });
  return who;
}

/** Tells the stage how they are bent now, and that they are let alone once the tool is. */
function useBent(
  photo: Photo,
  kind: PeopleKind,
  picked: Picked | null,
  moving: boolean,
) {
  const photoId = photo.id;
  const { steps, groups } = photo;
  const { someone, step, settings, person, ready } = picked ?? {};
  // biome-ignore lint/correctness/useExhaustiveDependencies: what of the photo it is told by
  const bending = useMemo((): Bending | null => {
    if (!someone || !settings || !ready) return null;
    return {
      stepId: step?.id ?? null,
      layer: null,
      within: null,
      plain: PLAIN[kind],
      person,
      over: overBent(photo, step ?? null, atNow(photoId)),
      bend: bendOf(kind, someone, settings),
      hand: moving ? 'moves' : null,
      marks: false,
    };
  }, [
    photoId,
    kind,
    steps,
    groups,
    someone,
    step,
    ready,
    moving,
    person && JSON.stringify(person),
    JSON.stringify(settings),
  ]);
  useLayoutEffect(() => setBending(photoId, bending), [photoId, bending]);
  useLayoutEffect(() => () => setBending(photoId, null), [photoId]);
}

/** The places the one picked is dragged by: those that are apart on the screen, of the part looked at first. */
function Handles({
  photoId,
  kind,
  picked,
  frame,
}: {
  photoId: string;
  kind: PeopleKind;
  picked: Picked;
  frame: Size;
}) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const finger = useFinger();
  const { part, side } = usePart();
  const { someone, own, settings } = picked;
  const apart = settings.eyesApart === true;
  const right = apart || side === 'right';
  const { face, handles } = useMemo(() => {
    const { width, height } = frame;
    if (kind === 'body') {
      const handles: Handle[] = bodyHandles(someone.points, width, height);
      return { face: null, handles };
    }
    const found = faceHandles(someone.points, width, height, right);
    const all: Handle[] = found?.handles ?? [];
    return { face: found?.face ?? null, handles: all };
  }, [kind, someone, frame, right]);
  const goes = useMemo(
    () => goesOf(kind, someone, face, frame),
    [kind, someone, face, frame],
  );
  const now = goes(settings);
  const ordered = useMemo(
    () => [
      ...handles.filter((each) => each.part === part),
      ...handles.filter((each) => each.part !== part),
    ],
    [handles, part],
  );
  // Which are there is told by where they are at rest: none goes under the hand.
  const zoom = useStageView((s) => s.zooms[photoId]) ?? 0;
  const scale = zoom / useScreenRatio();
  const rest = goes(own);
  const shown = apartOnScreen(
    ordered,
    ({ at }) => {
      const p = rest(at);
      return { x: p.x * scale, y: p.y * scale };
    },
    finger ? APART.finger : APART.mouse,
  );

  type Set = Partial<Record<string, number>>;
  const change = (handle: Handle, set: Set) =>
    withSide(
      set,
      handle.id.startsWith('eye-right') && right
        ? 'right'
        : handle.id.startsWith('eye-left') && side === 'left'
          ? 'left'
          : apart
            ? side
            : 'both',
    );
  const goesWith = (handle: Handle) => (set: Set) =>
    goes(settingsWith(kind, own, change(handle, set)));

  const onPress = (handle: Handle) => (event: ReactPointerEvent) => {
    const area = root.current;
    if (!area || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    if (kind === 'face') usePart.setState({ part: handle.part as typeof part });
    const from = rest(handle.at);
    const press = { x: event.clientX, y: event.clientY };
    follow(event, {
      of: [],
      slop: 2,
      move: (e) => {
        const px = frame.width / area.getBoundingClientRect().width;
        const set = draggedTo(
          handle,
          own as Record<string, number>,
          goesWith(handle),
          {
            x: from.x + (e.clientX - press.x) * px,
            y: from.y + (e.clientY - press.y) * px,
          },
        );
        moveTo(photoId, kind, change(handle, set));
      },
      end: (done, moved) => letGo(done && moved),
    });
  };
  const onKey = (handle: Handle) => (event: ReactKeyboardEvent) => {
    const way = ARROWS[event.key];
    if (!way || isTypingTarget(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    // The setting that goes most that way.
    const [drag] = [...handle.drags].sort(
      (a, b) =>
        Math.abs(b.along.x * way.x + b.along.y * way.y) -
        Math.abs(a.along.x * way.x + a.along.y * way.y),
    );
    const along = drag.along.x * way.x + drag.along.y * way.y;
    if (Math.abs(along) < 0.3) return;
    const by = Math.sign(along) * (event.shiftKey ? KEY.far : KEY.step);
    const { least, most } = lineOf(kind, drag.key);
    const was = Number((own as Record<string, number>)[drag.key]);
    const next = Math.min(most, Math.max(least, was + by));
    put(photoId, kind, change(handle, { [drag.key]: next }), {
      key: `people:${kind}:${drag.key}`,
    });
  };

  const hit = finger ? 44 : 22;
  return (
    <div ref={root} className="absolute inset-0">
      {kind === 'face' ? (
        <Outline points={someone.points} frame={frame} goes={now} />
      ) : null}
      {shown.map((handle) => {
        const at = now(handle.at);
        const names = handle.drags.map(({ key }) => t(lineOf(kind, key).name));
        return (
          <button
            key={handle.id}
            type="button"
            data-handle={handle.id}
            aria-label={t('{names}. Arrow keys change it.', {
              names: names.join(', '),
            })}
            onPointerDown={onPress(handle)}
            onKeyDown={onKey(handle)}
            onFocus={() => {
              if (kind === 'face') {
                usePart.setState({ part: handle.part as typeof part });
              }
            }}
            style={{
              left: `${(at.x / frame.width) * 100}%`,
              top: `${(at.y / frame.height) * 100}%`,
              width: hit,
              height: hit,
            }}
            className="group pointer-events-auto absolute grid -translate-1/2 cursor-move touch-none place-items-center outline-none"
          >
            <span
              aria-hidden="true"
              className={cn(
                'block size-2.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.5)] group-focus-visible:ring-3 group-focus-visible:ring-ring pointer-coarse:size-3.5',
                kind === 'body' || handle.part === part
                  ? 'bg-brand'
                  : 'bg-foreground/60',
              )}
            />
            <span
              aria-hidden="true"
              className="absolute bottom-full rounded-md bg-glass px-1.5 py-0.5 text-2xs whitespace-nowrap text-foreground opacity-0 shadow-lg ring-1 ring-border transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-active:opacity-100 motion-reduce:transition-none"
            >
              {names.join(' · ')}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The face's own line round it, where it is now. */
function Outline({
  points,
  frame,
  goes,
}: {
  points: readonly number[];
  frame: Size;
  goes: (p: XY) => XY;
}) {
  const line = useMemo(() => {
    const parts = faceParts(points, frame.width, frame.height);
    if (!parts) return '';
    const at = parts.oval.map(goes);
    return `M${at.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
  }, [points, frame, goes]);
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${frame.width} ${frame.height}`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full overflow-visible"
    >
      <path
        d={line}
        vectorEffect="non-scaling-stroke"
        className="fill-none stroke-black/35 stroke-3"
      />
      <path
        d={line}
        vectorEffect="non-scaling-stroke"
        className="fill-none stroke-white/80 stroke-1"
      />
    </svg>
  );
}
