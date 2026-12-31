'use client';

import {
  follow,
  msg,
  type ToolStageProps,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useRef,
} from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useStageFocus } from '../../../shared/lib/stage/stage-places';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  type Bent,
  bendable,
  bentOf,
  onPhoto,
} from '../../../shared/model/tools/bent-box';
import { ARROWS } from '../../../shared/ui/key-cross';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { putCorners } from '../model/bend';

const NAMES = [
  msg('Top left corner'),
  msg('Top right corner'),
  msg('Bottom right corner'),
  msg('Bottom left corner'),
];

/** Where the corners of a picture are on the photo, clockwise from its top left. */
const cornersOf = (bent: Bent): XY[] => [
  onPhoto(bent, 0, 0),
  onPhoto(bent, 1, 0),
  onPhoto(bent, 1, 1),
  onPhoto(bent, 0, 1),
];

/** The picture selected, by its four corners. */
export function CornersStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const stepId = photo && bendable(photo);
  const bent = photo && stepId ? bentOf(photo, stepId) : null;
  return stepId && bent ? (
    <Cornered photoId={photoId} stepId={stepId} corners={cornersOf(bent)} />
  ) : null;
}

function Cornered({
  photoId,
  stepId,
  corners,
}: {
  photoId: string;
  stepId: string;
  corners: readonly XY[];
}) {
  const t = useT();
  const frame = useFrame(photoId);
  const finger = useFinger();
  const root = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useStageFocus(first);
  const moved = (index: number, to: XY) =>
    corners.map((each, i) => (i === index ? to : each));

  const onDown = (index: number) => (event: ReactPointerEvent) => {
    const area = root.current;
    if (!area || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    const press = { x: event.clientX, y: event.clientY };
    const was = corners[index];
    follow(event, {
      slop: 2,
      move: (e) => {
        const box = area.getBoundingClientRect();
        // Where it would be dented or inside out, it stays as it was.
        putCorners(
          photoId,
          stepId,
          moved(index, {
            x: was.x + (e.clientX - press.x) / box.width,
            y: was.y + (e.clientY - press.y) / box.height,
          }),
          true,
        );
      },
    });
  };
  const onKey = (index: number) => (event: ReactKeyboardEvent) => {
    const way = ARROWS[event.key];
    const box = root.current?.getBoundingClientRect();
    if (!way || !box) return;
    event.preventDefault();
    event.stopPropagation();
    const by = event.shiftKey ? 10 : 1;
    const { x, y } = corners[index];
    putCorners(
      photoId,
      stepId,
      moved(index, {
        x: x + way.x * by * Math.max(1 / box.width, 1 / frame.width),
        y: y + way.y * by * Math.max(1 / box.height, 1 / frame.height),
      }),
    );
  };

  const d = `M${corners
    .map(({ x, y }) => `${x * frame.width} ${y * frame.height}`)
    .join('L')}Z`;
  const hit = finger ? 44 : 24;
  return (
    <div
      ref={root}
      data-corners-stage
      className="pointer-events-none absolute inset-0 select-none"
    >
      {/* A press that misses a corner is no press on what lies there: the picture stays picked. */}
      <div className="pointer-events-auto absolute -inset-[100vmax] touch-none" />
      <OnPicture frame={frame}>
        <path
          d={d}
          className="fill-none stroke-black/50 stroke-3 [vector-effect:non-scaling-stroke]"
        />
        <path
          d={d}
          className="fill-none stroke-white [vector-effect:non-scaling-stroke]"
        />
      </OnPicture>
      {corners.map(({ x, y }, index) => (
        <button
          key={NAMES[index]}
          ref={index ? undefined : first}
          type="button"
          data-picture-corner={index}
          aria-label={t('{name}. Arrow keys move it.', {
            name: t(NAMES[index]),
          })}
          aria-roledescription={t('movable corner')}
          onPointerDown={onDown(index)}
          onKeyDown={onKey(index)}
          style={{
            left: `${x * 100}%`,
            top: `${y * 100}%`,
            width: hit,
            height: hit,
          }}
          className="group pointer-events-auto absolute grid -translate-1/2 cursor-move touch-none place-items-center outline-none"
        >
          <span
            aria-hidden="true"
            className="block size-3 rounded-xs border border-black/40 bg-white shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand"
          />
        </button>
      ))}
    </div>
  );
}
