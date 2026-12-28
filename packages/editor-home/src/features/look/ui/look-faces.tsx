import { type CullReason, faceReasons } from '@photo/doc';
import {
  cn,
  type Look,
  ModelsCard,
  msg,
  type PhotoLooks,
  useIsPhone,
  useModelsNeed,
  useScreenRatio,
  useT,
} from '@photo/editor';
import type { FaceReading } from '@photo/engine';
import { Slider } from '@photo/ui/components/slider';
import { Spinner } from '@photo/ui/components/spinner';
import { useLayoutEffect, useRef } from 'react';

import { FACE_SPANS, likeLook, useLookLikes } from '../../../shared/model/look';
import { drawRound } from '../lib/draw';
import { facesOf, middleOf } from '../lib/faces';
import { usePhotoLook } from '../lib/use-look';
import { REASON_WORDS } from '../lib/words';
import { lookAtShare } from '../model/screen';

/** The models finding faces takes. */
export const FACE_MODELS = ['faces'];

/**
 * One face, its place in the photo with as much round it as every other's
 * (`span`, of the photo's shorter side): how large and how sharp each is can
 * be told from the next. How much is the person's to say, never made to fit
 * a face.
 */
function Face({
  face,
  look,
  span,
  side,
  name,
}: {
  face: FaceReading;
  look: Look;
  span: number;
  /** How wide and high it is, CSS px. */
  side: number;
  name: string;
}) {
  const t = useT();
  const ratio = useScreenRatio();
  const canvas = useRef<HTMLCanvasElement>(null);
  const { fit, own, photo } = look;
  const { x, y } = middleOf(face);
  const across = Math.round(side * ratio);
  const wide = photo ? span * Math.min(photo.width, photo.height) : 0;
  // What was made for the photo's place says enough of a wide one.
  const isEnough =
    fit && photo && (wide * fit.width) / photo.width >= across * 0.98;
  const picture = isEnough ? fit : (own ?? fit);

  useLayoutEffect(() => {
    if (canvas.current && picture && photo) {
      drawRound(canvas.current, picture, photo, { x, y }, wide);
    }
  });

  const reasons = faceReasons(face);
  return (
    <li className="grid content-start gap-1">
      <button
        type="button"
        aria-label={[
          name,
          ...reasons.map((each) => t(REASON_WORDS[each])),
        ].join(', ')}
        onClick={() => lookAtShare({ x, y })}
        className="overflow-hidden rounded-md bg-foreground/5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        style={{ width: side, height: side }}
      >
        <canvas
          ref={canvas}
          width={across}
          height={across}
          className="block size-full"
        />
      </button>
      {reasons.length ? <Reasons reasons={reasons} /> : null}
    </li>
  );
}

/** Why a photo or a face stood out, in words. */
export function Reasons({
  reasons,
  className,
}: {
  reasons: readonly CullReason[];
  className?: string;
}) {
  const t = useT();
  return (
    <span className={cn('flex flex-wrap gap-1', className)}>
      {reasons.map((reason) => (
        <span
          key={reason}
          data-reason={reason}
          className="rounded-full bg-warning/20 px-2 py-0.5 text-2xs whitespace-nowrap text-foreground"
        >
          {t(REASON_WORDS[reason])}
        </span>
      ))}
    </span>
  );
}

const { least, most } = FACE_SPANS;
/** The slider's steps, each as much closer as the one before. */
const STEPS = 100;
const RATIO = Math.log(most / least);

/** The room the panel has for faces, CSS px, and between two; on a phone they are a row. */
export const ROOM = 208;
const GAP = 8;
const PHONE_SIDE = 88;

/**
 * The faces of the photo marks are for, beside it: each as it is in the
 * photo, all as closely, with what stood out under it.
 */
export function LookFaces({ looks, id }: { looks: PhotoLooks; id: string }) {
  const t = useT();
  const look = usePhotoLook(looks, id);
  const span = useLookLikes((s) => s.faceSpan);
  const need = useModelsNeed(FACE_MODELS);
  const faces = facesOf(look);
  const isPhone = useIsPhone();
  const side = isPhone
    ? PHONE_SIDE
    : faces.length > 3
      ? (ROOM - GAP) / 2
      : ROOM;
  return (
    <aside
      aria-label={t('Faces')}
      className="flex w-60 shrink-0 flex-col gap-3 overflow-y-auto border-l border-border bg-background p-4 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent max-sm:w-full max-sm:gap-2 max-sm:border-t max-sm:border-l-0 max-sm:py-2"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-(length:--text-ui) font-normal whitespace-nowrap">
          {t('Faces')}
        </h3>
        <div className="w-24 px-1">
          <Slider
            aria-label={t('How close')}
            min={0}
            max={STEPS}
            value={[Math.round((1 - Math.log(span / least) / RATIO) * STEPS)]}
            onValueChange={(value) =>
              likeLook({
                faceSpan:
                  least *
                  Math.exp((1 - Number([value].flat()[0]) / STEPS) * RATIO),
              })
            }
          />
        </div>
      </div>
      {need.state !== 'here' ? (
        <ModelsCard
          items={FACE_MODELS}
          words={msg('Finding faces needs a model on this device: {size}.')}
        />
      ) : look.reading === undefined && !look.problem ? (
        <Spinner className="mx-auto mt-6 size-4 text-faint" />
      ) : faces.length ? (
        <ul
          className="m-0 flex list-none flex-wrap p-0 max-sm:flex-nowrap max-sm:overflow-x-auto"
          style={{ gap: GAP }}
        >
          {faces.map((face, i) => (
            <Face
              // Where it is tells one from another.
              key={`${id}:${face.box.x},${face.box.y}`}
              face={face}
              look={look}
              span={span}
              side={side}
              name={t('Face {number}', { number: i + 1 })}
            />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-xs text-muted-foreground">
          {look.reading
            ? t('No faces in this photo.')
            : t('This photo couldn’t be looked through.')}
        </p>
      )}
    </aside>
  );
}
