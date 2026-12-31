'use client';

import {
  StepPlaces,
  stepPlaces,
  type ToolStageProps,
  useEscape,
  usePhotoStore,
  useShownPicture,
  useStageView,
  useT,
} from '@photo/editor';
import { dimensionOf, type FormValues, labOf, type Size } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useState,
} from 'react';
import { toEighth } from '../../../shared/lib/eighths';
import { meanAt } from '../../../shared/lib/mean-color';
import { pathD } from '../../../shared/lib/path-svg';
import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import {
  dragOnStage,
  pictureUnder,
  pixelAt,
  type XY,
} from '../../../shared/lib/stage/drag-on-stage';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import {
  dimensionStep,
  lookOf,
  measured,
  PLACES,
  putDimension,
  useMeasuring,
} from '../model/dimension';

/** Shorter than this on the screen, a press isn't a drag. */
const LEAST = 4;
/** So many places along the way say how light it is there. */
const SAMPLES = 9;

/** ⇧ held: level, upright or at 45° from the place before. */
const leveled = (from: XY | undefined, to: XY, on: boolean) =>
  on && from ? toEighth(from, to, { width: 1, height: 1 }) : to;

/** A dimension as it will be written, drawn over the photo while it is measured. */
function Preview({ values, frame }: { values: FormValues; frame: Size }) {
  const { layout, text, px } = dimensionOf(values, frame);
  const { x, y, angle } = layout.label;
  const width =
    (Number(values.lineWidth) / 100) * Math.min(frame.width, frame.height);
  const color = String(values.color);
  const halo = String(values.halo);
  const strokes = pathD(layout.strokes);
  const fills = pathD(layout.fills);
  return (
    <OnPicture frame={frame}>
      <g data-dimension-preview={text}>
        {halo === 'transparent' ? null : (
          <g fill={halo} stroke={halo} strokeLinejoin="round">
            <path d={strokes} fill="none" strokeWidth={3 * width} />
            <path d={fills} strokeWidth={2 * width} />
          </g>
        )}
        <path d={strokes} fill="none" stroke={color} strokeWidth={width} />
        <path d={fills} fill={color} />
        <text
          transform={`translate(${x} ${y}) rotate(${(angle * 180) / Math.PI})`}
          fontSize={px}
          textAnchor="middle"
          dominantBaseline="central"
          fill={String(values.textColor)}
          stroke={halo === 'transparent' ? undefined : halo}
          strokeWidth={px * 0.2}
          paintOrder="stroke"
          className="font-studio"
        >
          {text}
        </text>
      </g>
    </OnPicture>
  );
}

/**
 * Measures on the photo: a drag from one place to the other, or a press at
 * each; an angle's corner, then a place on each side. The dimension
 * selected is moved by its places there, too.
 */
export function DimensionStage({ photoId, image }: ToolStageProps) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const way = useMeasuring((s) => s.way);
  const picture = useShownPicture(photoId, true);
  /** The places so far, in pixels of the photo, and the one under the hand. */
  const [places, setPlaces] = useState<readonly XY[]>([]);
  const [hand, setHand] = useState<XY | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another kind starts over
  useEffect(() => setPlaces([]), [way]);
  useEscape('tool', () => {
    if (!places.length) return false;
    setPlaces([]);
    setHand(null);
    return true;
  });
  if (!photo) return null;

  /** White on what is dark along the way, black on what is light. */
  const inkOn = (all: readonly XY[]) => {
    const [a, b] = [all[0], all[all.length - 1]];
    const light = Array.from({ length: SAMPLES }, (_, i) => {
      const by = i / (SAMPLES - 1);
      // One let go of while the next is drawn is no picture any more.
      const rgb = picture?.width
        ? meanAt(picture, {
            x: (a.x + (b.x - a.x) * by) / frame.width,
            y: (a.y + (b.y - a.y) * by) / frame.height,
          })
        : null;
      return rgb ? labOf(...rgb)[0] : 100;
    });
    const mean = light.reduce((sum, l) => sum + l, 0) / SAMPLES;
    return mean < 55 ? '#ffffff' : '#000000';
  };
  const valuesAt = (all: readonly XY[]) =>
    measured(
      way,
      all,
      frame,
      lookOf(photo, () => inkOn(all)),
    );
  const add = (more: readonly XY[]) => {
    const all = [...places, ...more];
    if (all.length < PLACES[way]) {
      setPlaces(all);
      setHand(null);
      return;
    }
    putDimension(photoId, valuesAt(all.slice(0, PLACES[way])));
    setPlaces([]);
    setHand(null);
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const box = pictureUnder(event.currentTarget).getBoundingClientRect();
    const finger = event.pointerType === 'touch';
    const start = pixelAt(box, frame, {
      x: event.clientX,
      y: event.clientY,
    });
    const from = leveled(places.at(-1), start, event.shiftKey);
    let far = false;
    let to = from;
    // The next place goes with the hand; the first starts a drag.
    const first = !places.length;
    if (first) setPlaces([from]);
    setHand(from);
    dragOnStage(event, {
      photoId,
      frame,
      slop: 0,
      move: (now) => {
        const { at, keys, dragged, client } = now;
        if (finger) {
          const r = (8 * frame.width) / box.width;
          showUnder(
            now,
            `M${at.x - r} ${at.y}h${2 * r}M${at.x} ${at.y - r}v${2 * r}`,
            frame,
          );
        }
        far ||=
          dragged &&
          Math.hypot(client.x - event.clientX, client.y - event.clientY) >=
            LEAST;
        to = leveled(
          first ? from : way === 'angular' ? places[0] : places.at(-1),
          at,
          keys.shift,
        );
        setHand(to);
      },
      end: (done) => {
        if (finger) fingerGone();
        if (!done) {
          setPlaces([]);
          setHand(null);
        } else if (first) {
          setPlaces([]);
          if (far) add([from, to]);
          else setPlaces([from]);
          setHand(null);
        } else add([to]);
      },
    });
  };
  const onHover = (over: Over | null) => {
    if (!places.length) return;
    setHand(
      over &&
        leveled(
          way === 'angular' ? places[0] : places.at(-1),
          over.at,
          over.shift,
        ),
    );
  };

  const all = hand ? [...places, hand] : places;
  const step = dimensionStep(photo);
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={crossCursor()}
      onPress={onPress}
      onHover={onHover}
      onEnter={(at) => add([at])}
      waits={places.length > 0}
      tellsKeys
      words={{
        label: t('Measure on the photo'),
        about: t(
          'Enter puts a cross on the photo and the arrows move it. Enter at one place and at another measures between them.',
        ),
      }}
    >
      {all.length > 1 ? <Preview values={valuesAt(all)} frame={frame} /> : null}
      {all.length === 1 ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-white bg-brand shadow-[0_0_0_1px_rgb(0_0_0/0.5)]"
          style={{
            left: `${(100 * all[0].x) / frame.width}%`,
            top: `${(100 * all[0].y) / frame.height}%`,
          }}
        />
      ) : null}
      {step && !places.length ? (
        <StepPlaces
          photoId={photoId}
          stepId={step.id}
          places={stepPlaces(step)}
          image={image}
        />
      ) : null}
    </PhotoSurface>
  );
}
