'use client';

import {
  easeKeys,
  keyMoments,
  removeKeys,
  setTimeline,
  timelineOf,
} from '@photo/doc';
import {
  cn,
  type Photo,
  seekTimeline,
  selectOne,
  usePicked,
  usePlayer,
  useT,
} from '@photo/editor';
import { type KeyEase, VIEW_TRACK } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { IconButton, NumberInput } from '@photo/ui-fields';
import { Trash2Icon } from 'lucide-react';
import {
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { selectedLayers } from '../../../shared/model/layer-actions';
import { clock, markStep } from '../lib/snap';
import { useMomentValues } from '../lib/use-moment-values';
import {
  editMotion,
  lengthOf,
  motionRows,
  removeTimeline,
  topIds,
  useMotion,
} from '../model/motion';
import { MomentValues } from './moment-values';
import { Movements } from './movements';
import { MotionFrame } from './panel';
import { TimelineRow } from './timeline-row';
import { Transitions } from './transitions';
import { TOUCH, Transport } from './transport';

/** Room past the timeline's end, in px. */
const PAST = 44;
/** The layers' names, staying at the side as the rest is moved along. */
const NAMES = 'sticky left-0 w-40 shrink-0 border-r bg-sidebar max-sm:w-24';
/** Room before its start, for a mark there. */
const START = 10;
const FPS = [12, 15, 24, 25, 30, 60];

/** How near the timeline is looked at, from all of it. */
function Near({
  fit,
  scale,
  className,
}: {
  fit: number;
  scale: number;
  className?: string;
}) {
  const t = useT();
  return (
    <label
      className={cn(
        'shrink-0 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground',
        className,
      )}
    >
      {t('Zoom')}
      <input
        type="range"
        min={0}
        max={100}
        aria-label={t('How near the timeline is')}
        value={Math.round((Math.log(scale / fit) / Math.log(20)) * 100)}
        onChange={(event) =>
          useMotion.setState({
            scale: fit * 20 ** (Number(event.target.value) / 100),
          })
        }
        className="w-24 accent-brand"
      />
    </label>
  );
}

/** How long it is and how many frames a second, and taking it away. */
function Settings({
  photo,
  fit,
  scale,
}: {
  photo: Photo;
  fit: number;
  scale: number;
}) {
  const t = useT();
  const { duration, fps } = lengthOf(photo);
  const line =
    'flex items-center justify-between gap-3 whitespace-nowrap text-muted-foreground';
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 font-mono text-2xs tabular-nums pointer-coarse:h-11"
          />
        }
      >
        <span className="sr-only">{t('Timeline settings')}</span>
        {t('{seconds} s · {fps} fps', { seconds: duration, fps })}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="top"
        aria-label={t('Timeline settings')}
        className="grid w-64 gap-2 p-3 text-xs"
      >
        <div className={line}>
          {t('Length')}
          <NumberInput
            label={t('How long it is')}
            unit="s"
            min={0.1}
            max={36_000}
            step={0.5}
            value={duration}
            onChange={(seconds) =>
              editMotion(photo.id, (now) =>
                setTimeline(now, { duration: seconds }),
              )
            }
            className="w-24"
          />
        </div>
        <div className={line}>
          {t('Frames a second')}
          <NativeSelect
            size="sm"
            aria-label={t('Frames a second')}
            value={String(fps)}
            onChange={(event) => {
              const next = Number(event.target.value);
              editMotion(photo.id, (now) => setTimeline(now, { fps: next }));
            }}
          >
            {FPS.map((each) => (
              <NativeSelectOption key={each} value={String(each)}>
                {each}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Near fit={fit} scale={scale} className="flex justify-between" />
        <Button
          variant="outline"
          size="sm"
          disabled={!timelineOf(photo)}
          onClick={() => removeTimeline(photo.id)}
          className="text-xs pointer-coarse:h-11"
        >
          <Trash2Icon aria-hidden />
          {t('Take the timeline off')}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** What can be done with the keys picked. */
function KeyTools({ photo }: { photo: Photo }) {
  const t = useT();
  const { id: photoId } = photo;
  const tracks = timelineOf(photo)?.timeline.tracks;
  // An undo may have taken some of them away.
  const keys = useMotion((s) => s.keys).filter(({ id, channel, t: at }) =>
    tracks
      ?.find((track) => track.id === id)
      ?.keys?.[channel]?.some((key) => Math.abs(key.t - at) < 1e-3),
  );
  const words: Record<KeyEase, string> = {
    smooth: t('Smoothly'),
    linear: t('Evenly'),
    hold: t('At once'),
  };
  if (!keys.length) return null;
  return (
    <div className="flex items-center gap-1">
      <NativeSelect
        size="sm"
        aria-label={t('How it goes on to the next')}
        defaultValue=""
        onChange={(event) => {
          const ease = event.target.value as KeyEase;
          editMotion(photoId, (now) => easeKeys(now, keys, ease));
        }}
        className="text-xs"
      >
        <NativeSelectOption value="" disabled>
          {t('Pace')}
        </NativeSelectOption>
        {(Object.keys(words) as KeyEase[]).map((ease) => (
          <NativeSelectOption key={ease} value={ease}>
            {words[ease]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <IconButton
        label={t('Take the keyframes off')}
        icon={<Trash2Icon />}
        onClick={() => {
          editMotion(photoId, (now) => removeKeys(now, keys));
          useMotion.setState({ keys: [] });
        }}
        className={TOUCH}
      />
    </div>
  );
}

/** The seconds over the rows; pressed or dragged along, the moment shown goes there. */
function Ruler({
  scale,
  duration,
  fps,
}: {
  scale: number;
  duration: number;
  fps: number;
}) {
  const t = useT();
  const time = usePlayer((s) => s.time);
  const ruler = useRef<HTMLDivElement>(null);
  const step = markStep(scale);
  const marks = Array.from(
    { length: Math.floor(duration / step + 1e-6) + 1 },
    (_, i) => i * step,
  );
  const go = (event: { clientX: number }) => {
    const left = ruler.current?.getBoundingClientRect().left ?? 0;
    const at = (event.clientX - left) / scale;
    seekTimeline(Math.round(at * fps) / fps);
  };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    go(event);
  };
  return (
    <div
      ref={ruler}
      role="slider"
      tabIndex={0}
      aria-label={t('Moment shown')}
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={Math.round(time * 1000) / 1000}
      aria-valuetext={clock(time)}
      onPointerDown={press}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) go(event);
      }}
      onKeyDown={(event) => {
        const by = event.shiftKey ? 10 : 1;
        const to =
          event.key === 'ArrowRight'
            ? time + by / fps
            : event.key === 'ArrowLeft'
              ? time - by / fps
              : event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? duration
                  : null;
        if (to === null) return;
        event.preventDefault();
        event.stopPropagation();
        seekTimeline(to);
      }}
      className="relative h-6 cursor-ew-resize touch-none outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-9"
      style={{ width: duration * scale + PAST }}
    >
      {marks.map((mark) => (
        <span
          key={mark}
          aria-hidden="true"
          className="absolute bottom-0 h-2 border-l border-border pl-1 font-mono text-2xs leading-none text-faint"
          style={{ left: mark * scale }}
        >
          <span className="absolute bottom-1.5 left-1 whitespace-nowrap">
            {clock(mark)}
          </span>
        </span>
      ))}
      <span
        aria-hidden="true"
        className="absolute inset-y-0 w-px bg-brand before:absolute before:top-0 before:left-1/2 before:size-2.5 before:-translate-x-1/2 before:rounded-b-full before:bg-brand"
        style={{ transform: `translateX(${time * scale}px)` }}
      />
    </div>
  );
}

/** Where it stands, over every row; brought back in sight when it leaves it. */
function Playhead({
  scale,
  area,
}: {
  scale: number;
  area: RefObject<HTMLDivElement | null>;
}) {
  const time = usePlayer((s) => s.time);
  const x = time * scale;
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const { scrollLeft } = element;
    const names = element.querySelector('[data-row-name]')?.clientWidth ?? 0;
    const wide = element.clientWidth - names;
    const at = START + x;
    if (at < scrollLeft || at > scrollLeft + wide) {
      element.scrollLeft = at - wide / 4;
    }
  }, [x, area]);
  return (
    <span
      aria-hidden="true"
      data-playhead
      className="absolute inset-y-0 w-px bg-brand"
      style={{ transform: `translateX(${x}px)` }}
    />
  );
}

/**
 * The timeline under the photo: when each layer is there, how it moves, and
 * the moment shown. What isn't on it yet is there all along, and gets a
 * place on it as it is moved.
 */
export function Timeline({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const t = useT();
  const { duration, fps } = lengthOf(photo);
  const rows = useMemo(() => motionRows(photo), [photo]);
  const picked = usePicked((s) => (s.photoId === photo.id ? s.ids : null));
  const selected = topIds(
    photo,
    selectedLayers(photo, picked?.length ? picked : null),
  );
  const ids = rows.map(({ id }) => id).filter((id) => selected.includes(id));

  // All of it fits, until it is looked at nearer.
  const area = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    const names = element.querySelector('[data-row-name]');
    const read = () =>
      setWidth(element.clientWidth - (names?.clientWidth ?? 0));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const fit = Math.max(1, width - START - PAST) / duration;
  const near = useMotion((s) => s.scale);
  const scale = Math.max(fit, near ?? 0);

  const stick = useCallback(
    (except: readonly string[]) => [
      0,
      duration,
      usePlayer.getState().time,
      ...rows
        .filter(({ id }) => !except.includes(id))
        .flatMap(({ start, end, track }) => [
          start,
          end,
          ...keyMoments(track).map(({ t: at }) => at),
        ]),
    ],
    [rows, duration],
  );
  const nameOf = ({ id, name }: { id: string; name: string }) =>
    id === VIEW_TRACK ? t('Whole picture') : t(name);
  const select = (id: string) =>
    selectOne(
      photo.id,
      id === VIEW_TRACK
        ? { kind: 'output' }
        : photo.groups[id]
          ? { kind: 'group', groupId: id }
          : { kind: 'step', stepId: id },
    );
  const isView = useMotion((s) => s.view);
  const moving = ids.length ? ids : isView ? [VIEW_TRACK] : [];

  const values = useMomentValues(photo, moving);

  return (
    <MotionFrame
      photo={photo}
      mode="timeline"
      className={className}
      onDelete={() => {
        const { keys } = useMotion.getState();
        if (!keys.length) return false;
        editMotion(photo.id, (now) => removeKeys(now, keys));
        useMotion.setState({ keys: [] });
        return true;
      }}
      tools={
        <>
          <Transport duration={duration} />
          <Movements photo={photo} ids={moving} />
          <Transitions photo={photo} ids={moving} />
          <MomentValues values={values} />
          <KeyTools photo={photo} />
        </>
      }
      end={
        <>
          <Near fit={fit} scale={scale} className="hidden @4xl:flex" />
          <Settings photo={photo} fit={fit} scale={scale} />
        </>
      }
    >
      <div
        ref={area}
        className="min-h-0 flex-1 scrollbar-thin overflow-auto scrollbar-thumb-border scrollbar-track-transparent"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            useMotion.setState({ keys: [] });
          }
        }}
      >
        <div className="relative w-max min-w-full">
          <div className="sticky top-0 z-30 flex bg-sidebar">
            <div className={cn(NAMES, 'z-10')} />
            <div style={{ paddingLeft: START }}>
              <Ruler scale={scale} duration={duration} fps={fps} />
            </div>
          </div>
          {rows.map((row) => {
            const isOn =
              row.id === VIEW_TRACK
                ? isView && !ids.length
                : selected.includes(row.id);
            return (
              <div key={row.id} className="flex border-b border-border/60">
                {/* Whole, on as many lines as it takes: the row is as tall. */}
                <button
                  type="button"
                  data-row-name
                  aria-pressed={isOn}
                  onClick={(event) => {
                    const adds =
                      event.shiftKey || event.metaKey || event.ctrlKey;
                    if (adds && row.id !== VIEW_TRACK) {
                      usePicked.getState().toggle(photo.id, row.id, ids.at(-1));
                      return;
                    }
                    useMotion.setState({ view: row.id === VIEW_TRACK });
                    select(row.id);
                  }}
                  className={cn(
                    NAMES,
                    'z-20 min-h-8 px-2 py-1 text-left text-xs [overflow-wrap:anywhere] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11',
                    isOn && 'bg-accent text-accent-foreground hover:bg-accent',
                  )}
                >
                  {nameOf(row)}
                </button>
                <div
                  className={cn('flex-1', isOn && 'bg-accent/40')}
                  style={{ paddingLeft: START }}
                >
                  <TimelineRow
                    photo={photo}
                    row={row}
                    name={nameOf(row)}
                    ids={ids}
                    isSelected={isOn}
                    scale={scale}
                    duration={duration}
                    fps={fps}
                    stick={stick}
                    onSelect={() => {
                      useMotion.setState({ view: row.id === VIEW_TRACK });
                      select(row.id);
                    }}
                  />
                </div>
              </div>
            );
          })}
          <div
            className="pointer-events-none absolute inset-y-0 left-40 z-10 max-sm:left-24"
            style={{ marginLeft: START }}
          >
            <Playhead scale={scale} area={area} />
          </div>
        </div>
      </div>
    </MotionFrame>
  );
}
