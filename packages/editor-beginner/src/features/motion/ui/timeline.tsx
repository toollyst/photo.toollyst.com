'use client';

import { easeKeys, keyMoments, removeKeys, timelineOf } from '@photo/doc';
import {
  cn,
  isAudioFile,
  isVideoFile,
  type Photo,
  selectOne,
  usePicked,
  usePlayer,
  useT,
} from '@photo/editor';
import { type KeyEase, VIEW_TRACK } from '@photo/engine';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { IconButton } from '@photo/ui-fields';
import { Trash2Icon } from 'lucide-react';
import {
  type DragEvent,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { selectedLayers } from '../../../shared/model/layer-actions';
import { mostTimes } from '../lib/snap';
import { useLanes } from '../lib/use-lanes';
import { useMomentValues } from '../lib/use-moment-values';
import { useNearer } from '../lib/use-nearer';
import { pickClip, putOn, takeOff } from '../model/clips';
import {
  editMotion,
  lengthOf,
  type MotionRow,
  motionRows,
  topIds,
  useMotion,
} from '../model/motion';
import type { Seen } from './clip-picture';
import { ClipTools } from './clip-tools';
import { LaneLine, NAMES, START } from './lane-line';
import { MomentValues } from './moment-values';
import { Movements } from './movements';
import { MotionFrame } from './panel';
import { PAST, Playhead, Ruler } from './ruler';
import { TimelineRow } from './timeline-row';
import { Near, Settings } from './timeline-settings';
import { Transitions } from './transitions';
import { TOUCH, Transport } from './transport';

/** The clips' pictures are drawn this far past what is seen, in px. */
const STEP = 256;

const isMedia = (file: { type: string; name: string }) =>
  isVideoFile(file) || isAudioFile(file);
/** Whether what is dragged over may go on the timeline: its name isn't told yet. */
const isMediaDrag = (event: DragEvent) =>
  [...event.dataTransfer.items].some(
    ({ kind, type }) =>
      kind === 'file' && (!type || /^(video|audio)\//.test(type)),
  );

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
  // What of it is looked at, by steps: the clips' pictures are drawn as far.
  const [seen, setSeen] = useState<Seen>({ from: 0, to: 2000 });
  const lookAt = useCallback(() => {
    const element = area.current;
    if (!element) return;
    const from = Math.floor(element.scrollLeft / STEP) * STEP - STEP;
    const to =
      Math.ceil((element.scrollLeft + element.clientWidth) / STEP) * STEP;
    setSeen((was) => (was.from === from && was.to === to ? was : { from, to }));
  }, []);
  const fit = Math.max(1, width - START - PAST) / duration;
  const near = useMotion((s) => s.scale);
  const scale = Math.min(fit * mostTimes(fit), Math.max(fit, near ?? 0));
  useNearer(area, scale, fit);
  useLayoutEffect(lookAt);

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
  const pickedSounds = useMotion((s) => s.sounds);
  const sounds =
    ids.length || photo.selection.kind !== 'output'
      ? []
      : rows.map(({ id }) => id).filter((id) => pickedSounds.includes(id));
  const moving = ids.length
    ? ids
    : isView && !sounds.length
      ? [VIEW_TRACK]
      : [];
  const clips = ids.length ? ids : sounds;
  /** Picks a row, or `adds` it to what is picked, or takes it out of it. */
  const pick = ({ id, clip }: MotionRow, adds = false) => {
    if (id === VIEW_TRACK) {
      select(id);
      useMotion.setState({ view: true, sounds: [] });
    } else if (adds && clip?.kind === 'sound') {
      select(VIEW_TRACK);
      useMotion.setState({
        view: false,
        sounds: sounds.includes(id)
          ? sounds.filter((each) => each !== id)
          : [...sounds, id],
      });
    } else if (adds) {
      usePicked.getState().toggle(photo.id, id, ids.at(-1));
    } else pickClip(photo, id);
  };
  const lanes = useLanes(rows);
  const [isOver, setIsOver] = useState(false);

  const values = useMomentValues(photo, moving);

  return (
    <MotionFrame
      photo={photo}
      mode="timeline"
      className={className}
      onDelete={() => {
        const { keys } = useMotion.getState();
        if (!keys.length) return takeOff(photo, clips);
        editMotion(photo.id, (now) => removeKeys(now, keys));
        useMotion.setState({ keys: [] });
        return true;
      }}
      tools={
        <>
          <Transport duration={duration} />
          <ClipTools photo={photo} rows={rows} picked={clips} />
          <Movements photo={photo} ids={moving} />
          <Transitions photo={photo} ids={sounds.length ? sounds : moving} />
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
      {/* biome-ignore lint/a11y/noStaticElementInteractions: files are dropped here; the button over it does the same */}
      <div
        className="relative flex min-h-0 flex-1 flex-col"
        {...(isOver ? { 'data-over': '' } : {})}
        onDragEnter={(event) => {
          if (!isMediaDrag(event)) return;
          // The studio's own place to drop files is not this one.
          event.stopPropagation();
          event.preventDefault();
          setIsOver(true);
        }}
        onDragOver={(event) => {
          if (isMediaDrag(event)) event.preventDefault();
        }}
        onDragLeave={(event) => {
          if (!isMediaDrag(event)) return;
          event.stopPropagation();
          const to = event.relatedTarget;
          if (!(to instanceof Node && event.currentTarget.contains(to))) {
            setIsOver(false);
          }
        }}
        onDrop={(event) => {
          setIsOver(false);
          const files = [...event.dataTransfer.files].filter(isMedia);
          if (!files.length) return;
          event.preventDefault();
          void putOn(photo.id, files);
        }}
      >
        <div
          ref={area}
          onScroll={lookAt}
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
                <Ruler
                  scale={scale}
                  seen={seen}
                  duration={duration}
                  fps={fps}
                />
              </div>
            </div>
            {lanes.map((lane) => (
              <LaneLine
                key={lane.key}
                lane={lane}
                nameOf={nameOf}
                picked={isView && !clips.length ? [VIEW_TRACK] : clips}
                onPick={pick}
              >
                {(row, isOn) => (
                  <TimelineRow
                    key={row.id}
                    photo={photo}
                    row={row}
                    name={nameOf(row)}
                    ids={clips}
                    isSelected={isOn}
                    scale={scale}
                    duration={duration}
                    fps={fps}
                    stick={stick}
                    seen={seen}
                    onSelect={(adds) => pick(row, adds)}
                  />
                )}
              </LaneLine>
            ))}
            <div
              className="pointer-events-none absolute inset-y-0 left-40 z-10 max-sm:left-24"
              style={{ marginLeft: START }}
            >
              <Playhead scale={scale} area={area} />
            </div>
          </div>
        </div>
        {isOver ? (
          <div className="pointer-events-none absolute inset-0 z-40 grid place-items-center rounded-lg border-2 border-dashed border-brand bg-sidebar/90 text-sm font-semibold text-brand">
            {t('Drop to put it on the timeline')}
          </div>
        ) : null}
      </div>
    </MotionFrame>
  );
}
