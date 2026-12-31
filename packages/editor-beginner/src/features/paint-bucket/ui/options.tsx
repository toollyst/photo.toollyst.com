'use client';

import {
  ColorButton,
  layerFrame,
  msg,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { LIVE_PAINT_GAPS } from '@photo/engine';
import { useId } from 'react';
import { ColorPicks } from '../../../shared/ui/color/paint-colors';
import { FillKinds, POUR_KINDS } from '../../../shared/ui/fill-part';
import { BarChip } from '../../../shared/ui/glass';
import {
  isPatternColored,
  PatternTiles,
} from '../../../shared/ui/pattern-picker';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says, Ways } from '../../../shared/ui/ways';
import {
  BUCKET_WAYS,
  FILL_DEFAULTS,
  type Fill,
  useBucket,
} from '../model/bucket';
import { useCanvas } from '../model/canvas';
import { useBucketColor } from '../model/color';
import { gapOf, setGap } from '../model/run';

const BucketWays = () => (
  <Ways
    ways={BUCKET_WAYS}
    now={useBucket((s) => s.way)}
    onPick={(way) => useBucket.setState({ way })}
  />
);

const Colors = ({ photoId }: { photoId: string }) => {
  const t = useT();
  return (
    <ColorPicks
      photoId={photoId}
      label={t('Paint color')}
      color={useBucketColor(photoId)}
      onPick={(color) => useBucket.setState({ color })}
    />
  );
};

/** The widest one repeat of a pattern is dragged to, in % of the photo's shorter side: Pattern size takes more. */
const LARGEST = 100;

/** What a space is filled with: a color, a gradient from it to another, or a pattern in it. */
const Paint = ({ photoId }: { photoId: string }) => {
  const t = useT();
  const id = useId();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const fill = useBucket((s) => s.fill);
  const color = useBucketColor(photoId);
  const values = { ...FILL_DEFAULTS, ...fill } as Fill;
  const kind = String(values.fillStyle);
  const set = (next: Fill) =>
    useBucket.setState({ fill: { ...fill, ...next } });
  const first = (
    <ColorButton
      label={t('Paint color')}
      value={color}
      onChange={(next) => useBucket.setState({ color: next })}
    />
  );
  return (
    <>
      <FillKinds
        kinds={POUR_KINDS}
        value={kind}
        onPick={(next) =>
          next === 'solid'
            ? useBucket.setState({ fill: null })
            : set({ fillStyle: next })
        }
      />
      {kind === 'solid' ? (
        <div className="flex flex-wrap items-center gap-y-1.5">
          <Colors photoId={photoId} />
        </div>
      ) : null}
      {kind === 'gradient' || kind === 'radial' ? (
        <div className="flex flex-wrap items-center gap-2">
          {first}
          <ColorButton
            label={t('End color')}
            value={String(values.fillEnd)}
            alpha
            onChange={(fillEnd) => set({ fillEnd })}
          />
        </div>
      ) : null}
      {kind === 'gradient' ? (
        <ValueLine
          id={`${id}-angle`}
          name={t('Angle')}
          unit="°"
          value={Math.round(Number(values.fillAngle))}
          least={0}
          most={360}
          toSlider={(at) => at / 360}
          fromSlider={(at) => Math.round(at * 360)}
          onChange={(fillAngle) => set({ fillAngle })}
        />
      ) : null}
      {kind === 'pattern' && photo ? (
        <>
          <PatternTiles photo={photo} values={values} onPick={set} />
          {isPatternColored(values) ? (
            <div className="flex flex-wrap items-center gap-2">
              {first}
              <ColorButton
                label={t('Pattern background')}
                value={String(values.fillPatternBackground)}
                alpha
                onChange={(fillPatternBackground) =>
                  set({ fillPatternBackground })
                }
              />
            </div>
          ) : null}
          <ValueLine
            id={`${id}-size`}
            name={t('Pattern size')}
            unit="%"
            value={Number(values.fillPatternSize)}
            least={0.5}
            most={LARGEST}
            toSlider={(at) => Math.sqrt(at / LARGEST)}
            fromSlider={(at) => Math.round(at * at * LARGEST * 10) / 10}
            onChange={(fillPatternSize) => set({ fillPatternSize })}
          />
        </>
      ) : null}
    </>
  );
};

const GAPS = [
  { gap: LIVE_PAINT_GAPS.none, name: msg('None') },
  { gap: LIVE_PAINT_GAPS.small, name: msg('Small') },
  { gap: LIVE_PAINT_GAPS.medium, name: msg('Medium') },
  { gap: LIVE_PAINT_GAPS.large, name: msg('Large') },
];

/** The widest line it paints, in % of the photo's shorter side. */
const WIDEST = 10;

/** The bucket's options: what it paints, with what, the gaps it closes, and what becomes of the lines. */
export function BucketOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const { way, width, keep } = useBucket();
  const { canvas, seen } = useCanvas(photoId);
  // Its frame, once the photo is there.
  const short = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    const { width, height } = photo
      ? layerFrame(photo)
      : { width: 1, height: 1 };
    return Math.min(width, height);
  });
  if (!canvas) {
    return (
      <Says>
        {t('Draw lines first, or select shapes and paths that cross.')}
      </Says>
    );
  }
  const says = BUCKET_WAYS.find((each) => each.way === way)?.says ?? '';
  const gap = gapOf(photoId, canvas);
  const gaps = seen?.layout.graph.gaps.length ?? 0;
  const most = Math.max(2, Math.round((short * WIDEST) / 100));
  return (
    <div className="grid grid-cols-1 gap-3">
      <div
        role="toolbar"
        aria-label={t('What it paints')}
        className="flex flex-wrap gap-1"
      >
        <BucketWays />
      </div>
      <Says>{t(says)}</Says>
      {way === 'clear' ? null : (
        <div className="pointer-coarse:hidden">
          <Says>{t('Hold ⌥ and press to pick up the paint there.')}</Says>
        </div>
      )}
      {way === 'space' ? <Paint photoId={photoId} /> : null}
      {way === 'line' ? (
        <div className="flex flex-wrap items-center gap-y-1.5">
          <Colors photoId={photoId} />
        </div>
      ) : null}
      {way === 'line' ? (
        <ValueLine
          id={`${id}-width`}
          name={t('Line width')}
          unit="px"
          value={Math.round((short * width) / 100)}
          least={0}
          most={most}
          toSlider={(px) => Math.sqrt(px / most)}
          fromSlider={(at) => Math.round(at * at * most)}
          onChange={(px) => useBucket.setState({ width: (100 * px) / short })}
        />
      ) : null}
      <section
        aria-label={t('Gaps closed')}
        className="grid grid-cols-1 gap-1.5"
      >
        <h3 className="m-0 text-xs font-medium whitespace-nowrap">
          {t('Gaps closed')}
        </h3>
        <div className="flex flex-wrap gap-1">
          {GAPS.map((each) => (
            <BarChip
              key={each.gap}
              data-gap={each.gap}
              pressed={each.gap === gap}
              onClick={() => setGap(photoId, canvas, each.gap)}
            >
              {t(each.name, undefined, 'gap')}
            </BarChip>
          ))}
        </div>
        <Says>
          {gaps
            ? gaps === 1
              ? t('One gap is closed, marked on the photo.')
              : t('{count} gaps are closed, marked on the photo.', {
                  count: gaps,
                })
            : t('No gap is closed.')}
        </Says>
      </section>
      {canvas.stepId ? null : (
        <div className="grid grid-cols-1 gap-1.5">
          <BarChip
            data-keep-lines
            pressed={keep ?? canvas.loses}
            onClick={() =>
              useBucket.setState({ keep: !(keep ?? canvas.loses) })
            }
            className="justify-self-start"
          >
            {t('Keep the lines as they are')}
          </BarChip>
          <Says>
            {(keep ?? canvas.loses)
              ? t('The paint goes on a layer of its own under them.')
              : t(
                  'The lines become part of the paint: moved, their spaces keep their colors.',
                )}
          </Says>
        </div>
      )}
    </div>
  );
}

/** The color and the ways, in a phone's row. */
export function BucketRow({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <>
      <ColorButton
        label={t('Paint color')}
        value={useBucketColor(photoId)}
        onChange={(color) => useBucket.setState({ color })}
      />
      <BucketWays />
    </>
  );
}
