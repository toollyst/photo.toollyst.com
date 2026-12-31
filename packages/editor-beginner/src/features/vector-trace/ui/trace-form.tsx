'use client';

import type { TraceRequest } from '@photo/doc';
import { tracedPoints } from '@photo/doc';
import {
  HELD_CLASS,
  msg,
  type Photo,
  putTrace,
  useDelayed,
  useHold,
  useT,
} from '@photo/editor';
import {
  MIN_TRACE_COLORS,
  speckOf,
  TRACE_COLORS,
  TRACE_DETAIL,
  type TracePreset,
} from '@photo/engine';
import { Spinner } from '@photo/ui/components/spinner';
import { EyeIcon, ImageIcon, PencilLineIcon, ShapesIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

import { featureForm } from '../../../shared/lib/feature-forms';
import { say } from '../../../shared/lib/say';
import {
  holdLook,
  type Look,
  lookOver,
  pressLook,
} from '../../../shared/model/stage/looks';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says, type WayOf, Ways } from '../../../shared/ui/ways';
import {
  askTrace,
  leaveTrace,
  shapesAskedFor,
  useTracing,
} from '../model/tracing';

const KINDS: readonly WayOf<TracePreset>[] = [
  {
    way: 'logo',
    name: msg('Logo'),
    icon: ShapesIcon,
    says: msg('Flat colors with clean edges.'),
  },
  {
    way: 'sketch',
    name: msg('Ink drawing'),
    icon: PencilLineIcon,
    says: msg('The ink alone, in black, on a layer over the paper.'),
  },
  {
    way: 'photo',
    name: msg('Photo'),
    icon: ImageIcon,
    says: msg('Areas of flat color, like a poster.'),
  },
];

/** The slider ends here; more can be typed. */
const MOST_COLORS = 64;
const MOST_TYPED = 1000;
const MOST_SPECK = 100;

const colorsAt = (at: number) =>
  Math.round(MIN_TRACE_COLORS * (MOST_COLORS / MIN_TRACE_COLORS) ** at);
const placeOfColors = (n: number) =>
  Math.log(n / MIN_TRACE_COLORS) / Math.log(MOST_COLORS / MIN_TRACE_COLORS);

/** The photo without the trace: as it is. */
const asItIs = (photoId: string): Look => ({
  photoId,
  key: 'untraced',
  make: () => null,
});

/** Shows the photo without the shapes: as long as it is held, or until it is pressed again. */
function Before({ photoId, look }: { photoId: string; look: Look | null }) {
  const t = useT();
  const [off, setOff] = useState(false);
  const hold = useHold(() =>
    holdLook(photoId, asItIs(photoId), t('Image trace')),
  );
  // Another trace shows as it comes.
  const [of, setOf] = useState(look);
  if (of !== look) {
    setOf(look);
    setOff(false);
  }
  return (
    <BarChip
      {...hold}
      pressed={off}
      disabled={!look}
      onClick={() => {
        lookOver(off ? look : null);
        setOff(!off);
      }}
      className={HELD_CLASS}
    >
      <EyeIcon className="size-4" />
      {t('Before')}
    </BarChip>
  );
}

/** What it is, how many colors, how close, and the dots left out: the shapes it gives are seen on the photo as they would be put on it. */
function TraceForm({
  photo,
  value,
  onChange,
}: {
  photo: Photo;
  value: TraceRequest;
  onChange: (value: TraceRequest) => void;
}) {
  const t = useT();
  const id = useId();
  useEffect(() => askTrace(photo, value), [photo, value]);
  useEffect(() => leaveTrace, []);
  const now = useTracing((s) => s.now);
  const slow = useDelayed(!!now?.doing);
  const traced = now?.done?.traced ?? null;
  const preset = value.preset ?? traced?.preset ?? null;
  const kind = KINDS.find(({ way }) => way === preset);
  const set = (key: 'colors' | 'detail' | 'speck', to: number | undefined) => {
    const { [key]: _, ...rest } = value;
    onChange(to === undefined ? rest : { ...rest, [key]: to });
  };
  /** A value that goes back to what suits the picture. */
  const own = (key: 'colors' | 'detail' | 'speck') => ({
    keys: [key],
    of: {
      photoId: photo.id,
      reset: () => set(key, undefined),
      without: () => ({ photoId: photo.id, reset: () => null }),
      changed: () => value[key] !== undefined,
    },
  });
  const speck = preset
    ? speckOf(
        preset,
        traced?.width ?? photo.source.width,
        traced?.height ?? photo.source.height,
      )
    : 0;
  return (
    <div className="grid grid-cols-1 gap-1.5 pr-6 pointer-coarse:pr-11">
      <div
        role="toolbar"
        aria-label={t('What the picture is')}
        className="flex flex-wrap gap-1"
      >
        <Ways
          ways={KINDS}
          now={preset as TracePreset}
          onPick={(way) =>
            way !== preset &&
            onChange({
              preset: way,
              ...(value.detail === undefined ? {} : { detail: value.detail }),
              ...(value.from ? { from: value.from } : {}),
            })
          }
        />
      </div>
      <Says>{t(kind?.says ?? msg('Looking at the picture…'))}</Says>
      <ValueLine
        id={`${id}-colors`}
        name={t('Colors')}
        value={
          preset === 'sketch'
            ? 1
            : (value.colors ??
              traced?.shapes.length ??
              TRACE_COLORS.photo ??
              MIN_TRACE_COLORS)
        }
        least={preset === 'sketch' ? 1 : MIN_TRACE_COLORS}
        most={MOST_TYPED}
        disabled={preset === 'sketch'}
        toSlider={placeOfColors}
        fromSlider={colorsAt}
        onChange={(colors) => set('colors', colors)}
        {...own('colors')}
      />
      <ValueLine
        id={`${id}-detail`}
        name={t('Detail')}
        value={value.detail ?? TRACE_DETAIL}
        least={0}
        most={100}
        toSlider={(at) => at / 100}
        fromSlider={(at) => Math.round(at * 100)}
        onChange={(detail) => set('detail', detail)}
        {...own('detail')}
      />
      <ValueLine
        id={`${id}-speck`}
        name={t('Leave out dots under')}
        unit="px"
        value={value.speck ?? speck}
        least={0}
        most={MOST_TYPED}
        toSlider={(at) => Math.sqrt(at / MOST_SPECK)}
        fromSlider={(at) => Math.round(at * at * MOST_SPECK)}
        onChange={(px) => set('speck', px)}
        {...own('speck')}
      />
      <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
        <p
          role="status"
          aria-busy={!!now?.doing}
          data-trace-said
          className="m-0 flex min-w-0 flex-1 items-center gap-2 text-xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {slow ? (
            <Spinner
              aria-hidden
              className="size-3.5 shrink-0 motion-reduce:animate-none"
            />
          ) : null}
          <span className="min-w-0">
            {slow && now?.doing
              ? t(now.doing)
              : now?.failed
                ? t('Could not trace the image')
                : traced
                  ? traced.shapes.length
                    ? t('{outlines} outlines, {points} points', {
                        outlines: traced.shapes
                          .reduce((sum, { path }) => sum + path.length, 0)
                          .toLocaleString('en'),
                        points: tracedPoints(traced).toLocaleString('en'),
                      })
                    : t('Nothing to trace')
                  : null}
          </span>
        </p>
        <Before photoId={photo.id} look={now?.done?.look ?? null} />
      </div>
    </div>
  );
}

/** Puts on what is seen, waiting for it when it is still worked out. */
async function put(photo: Photo): Promise<boolean> {
  const done = await shapesAskedFor();
  if (!done?.traced.shapes.length) {
    say(msg('Nothing to trace'));
    return false;
  }
  // It stands on the stage until the photo itself shows it.
  void pressLook(done.look, async () => putTrace(photo.id, done.traced));
  return true;
}

export const traceForm = featureForm<'trace', TraceRequest>({
  id: 'trace',
  start: () => ({}),
  Form: TraceForm,
  run: put,
});

/** The picture selected, alone. */
export const tracePictureForm = featureForm<'trace-picture', TraceRequest>({
  id: 'trace-picture',
  start: ({ selection }) =>
    selection.kind === 'step' ? { from: selection.stepId } : {},
  Form: TraceForm,
  run: put,
});
