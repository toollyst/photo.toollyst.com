'use client';

import { ownStep, type Step } from '@photo/doc';
import { cn, msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { PHOTO_LAYERS, setTurnProp } from '../../../shared/lib/photo-layers';
import { Ruler } from '../../../shared/ui/ruler';

/** A photo layer's values, its defaults where it has none. */
function toolValues(step: Step | undefined) {
  const tool = step ? getTool(step.toolId) : undefined;
  return tool && step ? valuesOf(tool, step) : {};
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** `w:h` in its smallest whole numbers. */
function ratioText(width: number, height: number) {
  const by = gcd(Math.round(width), Math.round(height)) || 1;
  return `${Math.round(width) / by}:${Math.round(height) / by}`;
}

/** `4:5` as a number: width over height. */
const ratioOf = (ratio: string) => {
  const [width, height] = ratio.split(':').map(Number);
  return width / height;
};

/** A ratio's shape, as large as fits 22 × 22 px. */
const fitIn = (ratio: number) =>
  ratio >= 1
    ? { width: 22, height: Math.max(8, 22 / ratio) }
    : { width: Math.max(8, 22 * ratio), height: 22 };

const BUTTON =
  'flex size-[52px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-xl text-2xs whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none';

const signedDegrees = (value: number) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}°`;

/**
 * Cropping, over the dock: each ratio as its own shape, a quarter turn and
 * a mirror, and straightening on a ruler. The frame is on the photo. On a
 * phone the shapes take the row, the turn and the mirror go under them; in
 * the column (`column`) the shapes take two.
 */
export function CropPop({
  photo,
  column = false,
}: {
  photo: Photo;
  column?: boolean;
}) {
  const t = useT();
  const crop = ownStep(photo, PHOTO_LAYERS.crop);
  const turn = toolValues(ownStep(photo, PHOTO_LAYERS.turn));
  const rotate = Number(turn.rotate ?? 0);
  const flipped = !!turn.flipH;
  const angle = Number(turn.angle ?? 0);
  const aspect = String(toolValues(crop).aspect ?? 'free');
  // The photo's own shape, as it is turned.
  const [width, height] =
    rotate % 180
      ? [photo.source.height, photo.source.width]
      : [photo.source.width, photo.source.height];
  const original = ratioText(width, height);
  const ratios = [
    { id: 'free', name: msg('Free'), shape: width / height },
    { id: original, name: msg('Original'), shape: width / height },
    { id: '1:1', name: msg('Square'), shape: 1 },
    { id: '4:5', name: '4:5', shape: 4 / 5 },
    { id: '9:16', name: '9:16', shape: 9 / 16 },
    { id: '16:9', name: '16:9', shape: 16 / 9 },
  ].filter(
    // A square or 4:5 photo's Original is that ratio already.
    (_, index, all) =>
      index !== 1 || !all.slice(2).some((each) => each.id === original),
  );

  return (
    <div
      className={cn('flex max-w-full flex-col gap-2.5', !column && 'w-[448px]')}
    >
      <div className="flex flex-wrap items-center justify-center">
        <div
          role="toolbar"
          aria-label={t('Shape')}
          className={cn(
            'flex gap-0.5 overflow-x-auto scrollbar-none max-sm:w-full max-sm:justify-between',
            column && 'grid w-full grid-cols-3 justify-items-center',
          )}
        >
          {ratios.map(({ id, name, shape }) => {
            const on = aspect === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  if (crop && !on) {
                    usePhotoStore
                      .getState()
                      .editStepProps(photo.id, crop.id, [['layer.aspect', id]]);
                  }
                }}
                className={cn(BUTTON, on && 'text-foreground')}
              >
                <span
                  aria-hidden="true"
                  className="grid size-[22px] place-items-center"
                >
                  <span
                    className={cn(
                      'rounded-xs border-[1.5px] border-current',
                      id === 'free' && 'border-dashed',
                      on && 'bg-foreground/15',
                    )}
                    style={fitIn(id === 'free' ? shape : ratioOf(id))}
                  />
                </span>
                {t(name)}
              </button>
            );
          })}
        </div>
        <span
          aria-hidden="true"
          className={cn(
            'mx-2 h-[30px] w-px shrink-0 bg-foreground/15 max-sm:hidden',
            column && 'mx-0 my-1.5 h-px w-full',
          )}
        />
        <button
          type="button"
          title={t('Rotate left 90°')}
          onClick={() => setTurnProp(photo.id, 'rotate', (rotate + 270) % 360)}
          className={BUTTON}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="7.5" y="10" width="11" height="11" rx="2" />
            <path d="M15.5 6.5A7 7 0 0 0 5 9.2" />
            <path d="M3.6 6.9l1.4 2.4 2.5-1.2" />
          </svg>
          {t('Rotate')}
        </button>
        <button
          type="button"
          title={t('Flip horizontally')}
          aria-pressed={flipped}
          onClick={() => setTurnProp(photo.id, 'flipH', !flipped)}
          className={cn(BUTTON, 'aria-pressed:text-foreground')}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3v2.5M12 9v2.5M12 15v2.5M12 21v-0.5" />
            <path d="M9 7L3.5 18H9z" />
            <path d="M15 7l5.5 11H15z" fill="currentColor" fillOpacity="0.35" />
          </svg>
          {t('Flip')}
        </button>
      </div>
      <Ruler
        name={t('Straighten')}
        valueText={signedDegrees(angle)}
        widest={signedDegrees(-44.8)}
        value={angle}
        min={-45}
        max={45}
        scale={8}
        ticks={[1, 5]}
        step={0.1}
        onChange={(next) => setTurnProp(photo.id, 'angle', next)}
      />
    </div>
  );
}

/** Crop's options in the column. */
export function CropOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <CropPop photo={photo} column /> : null;
}
