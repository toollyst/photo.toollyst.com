'use client';

import { inGroup } from '@photo/doc';
import {
  boxOn,
  cn,
  flatAt,
  ImageStage,
  type Photo,
  ProposalPreview,
  StageHandles,
  selectOne,
  toolOf,
  useDelayed,
  useHeldTool,
  useNudgeKeys,
  usePhotoStore,
  useStageEdit,
  useT,
  useTools,
} from '@photo/editor';
import { Spinner } from '@photo/ui/components/spinner';
import type { CSSProperties } from 'react';
import { ADD_DRAG_TYPE, addItemById } from '../../../features/add-items';
import { NamedOver } from '../../../features/area-tools';
import { DepthOver } from '../../../features/blur';
import { SampleMarks } from '../../../features/color-samples';
import { useStageCompare, useStageLook } from '../../../features/compare';
import { HorizonOver, ShadowOver } from '../../../features/fit-background';
import { FocusOver } from '../../../features/focus-point';
import {
  Guides,
  grabGuide,
  guideNear,
  useRulers,
} from '../../../features/guides';
import { PaceOver } from '../../../features/laid-together';
import { EffectOver } from '../../../features/layer-effects';
import { CountMarks } from '../../../features/measure';
import { MotionOver, useMomentShown } from '../../../features/motion';
import { editPoints } from '../../../features/path-tools';
import { useSpotPrintLook } from '../../../features/print-preview';
import {
  LayerMarks,
  SpotsOver,
  useSpotsShown,
} from '../../../features/retouch-tools';
import {
  EyesFilter,
  InsideCover,
  PageMarks,
  PhotoOver,
  TiledRound,
  useEyesClass,
  useSeenGround,
} from '../../../features/seen-as';
import { TextRoomOver } from '../../../features/text-layout';
import { typeInSelected } from '../../../features/text-tool';
import { selectPhoto } from '../../../shared/lib/photo-layers';
import { useComparing } from '../../../shared/model/stage/compare';
import { lookAt } from '../../../shared/model/stage/looking';
import { usePrint } from '../../../shared/model/stage/print';
import { useSeenAs, useSeenWay } from '../../../shared/model/stage/seen-as';
import { useShownEdge } from '../../../shared/model/stage/shown-edge';
import {
  useEditedPattern,
  useWatchedPattern,
} from '../../../shared/model/tools/pattern-edit';
import { useStrokesStage } from '../../../shared/model/tools/strokes';
import { useTyping } from '../../../shared/model/tools/typing';
import { ColorDropper } from '../../../shared/ui/color/color-dropper';
import { MadeOver } from '../../../shared/ui/made-over';
import { useGround } from '../lib/use-ground';
import { useMaskGround } from '../lib/use-mask-ground';
import { usePatternGround } from '../lib/use-pattern-ground';
import { BentOver } from './bent-over';
import { ClippingMarks } from './clipping-marks';
import { MaskOver } from './mask-over';
import { PaintedArea } from './painted-area';
import { SelectionEdge } from './selection-edge';
import { SelectionSaid } from './selection-said';
import { StrokesOver } from './strokes-over';

/** What a press on the stage does to the view, by the tool in hand. */
const HANDS: Record<string, 'pan' | 'turn' | undefined> = {
  hand: 'pan',
  'turn-view': 'turn',
};

const selectNothing = (photoId: string) =>
  selectOne(photoId, { kind: 'output' });

/**
 * The photo on the dot grid, always the whole picture, its name and size
 * above it. A click on a text, shape or picture picks it (and drags it); on
 * the rest of the photo, the photo; off the photo, nothing. Crop shows its
 * frame over the uncropped photo; a tool with a part on the stage (Erase, the
 * brush) has the presses to itself. The room round it (`className`) is what
 * always stands there: nothing covers the photo as it fits.
 */
export function BeginnerStage({
  photo,
  still = false,
  glides,
  onDrawn,
  rulerTop = 0,
  className,
  style,
}: {
  photo: Photo;
  /** Another photo is on its way here, or this one is: nothing on it is held. */
  still?: boolean;
  /** It moves to where a sheet that comes or goes leaves it. */
  glides?: boolean;
  /** Called once its picture shows. */
  onDrawn?: () => void;
  /** Where the rulers begin, under what lies over the top of the stage. */
  rulerTop?: number;
  className?: string;
  style?: CSSProperties;
}) {
  // Its bar lies where the name does.
  const printing = usePrint((s) => s.on);
  const t = useT();
  const held = useHeldTool(photo.id);
  const lent = useTools((s) => s.lent);
  const tool = toolOf(held);
  const Tool = tool?.kind === 'held' ? tool.Stage : undefined;
  const frames = tool?.kind === 'held' ? tool.frames : undefined;
  const cropping = !!frames;
  // Drawing a selection is about the picture: the layer selected has no
  // handles on it, and the arrows are not that layer's.
  const selecting = tool?.group === 'area';
  const computing = usePhotoStore((s) => !!s.computing[photo.id]);
  // What a slow layer says it is doing; shown only once it takes a while.
  const status = usePhotoStore((s) => s.status[photo.id]);
  // A long layer says itself how far it is, off the photo (`LongLayerPill`).
  const long = usePhotoStore((s) => photo.id in s.progress);
  const slow = useDelayed(computing);
  // Each letter is seen as it comes: nothing over them says there is more to draw.
  const typing = useTyping(photo.id) !== null;
  const compared = useComparing(photo.id) !== null;
  // A moment of its timeline in its place, worked on there; a tool takes it back.
  const moment =
    useMomentShown(photo) && !Tool && !still && !compared && !printing;
  useWatchedPattern(photo.id);
  const pattern = useEditedPattern(photo.id)?.swatch ?? null;
  const dragging = useTools((s) => s.dragging);
  const all = useStageEdit(photo, {
    lab: false,
    whole: true,
    masks: 'input',
    preview: selecting || compared,
    picks: !Tool || !dragging,
  });
  const way = useSeenWay(photo);
  /** While a pattern is changed, or only some layers are seen, nothing but those is there. */
  const there = pattern ? [pattern] : way?.of === 'only' ? way.ids : null;
  const edit = there
    ? {
        ...all,
        pickable: all.pickable.filter(({ stepId }) =>
          photo.steps.some(
            (step) =>
              step.id === stepId &&
              there.some((id) => id === stepId || inGroup(photo, step, id)),
          ),
        ),
      }
    : all;
  /** A press on what isn't on it. */
  const pressPhoto = () =>
    pattern
      ? selectOne(photo.id, { kind: 'group', groupId: pattern })
      : selectPhoto(photo.id);
  useNudgeKeys(photo, edit, !still && !selecting && !compared && !moment);
  const spots = useSpotsShown(photo.id);
  const stage = useStrokesStage(photo, edit.image);
  const { ground: framed, coming } = useGround(
    photo,
    still ? undefined : frames,
  );
  const bare = useMaskGround(photo);
  const repeated = usePatternGround(photo);
  const seen = useSeenGround(photo);
  const inside = useSeenAs((s) => s.inside);
  const tiled = useSeenAs((s) => s.tiled);
  const eyes = useEyesClass();
  const ground = framed ?? (still ? null : (bare ?? repeated ?? seen));
  const frame = edit.shownFrame;
  const looked = useStageLook(photo, frame);
  const printed = useSpotPrintLook(photo, frame);
  const look = looked ?? printed;
  const compare = useStageCompare(photo, frame);
  /** What is drawn about the photo has no place on what shows. */
  const gone =
    still || cropping || !!framed || edit.overInput || edit.firstLooking;
  const away = gone || !!ground || moment;
  const left = useShownEdge((s) => s.left === photo.id);
  const rulers = useRulers(photo, edit.highlight, rulerTop);

  /** Something dragged from the Add sheet, dropped where it should go. */
  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    const id = event.dataTransfer.getData(ADD_DRAG_TYPE);
    if (!id) return;
    event.preventDefault();
    const box = boxOn(event.currentTarget);
    addItemById(photo.id, id, {
      x: (flatAt(event).x - box.left) / box.width,
      y: (flatAt(event).y - box.top) / box.height,
    });
  };

  return (
    <ImageStage
      image={stage.image}
      onFrame={stage.onFrame}
      ground={ground}
      look={ground || still ? null : look}
      compare={ground || still ? null : compare}
      alt={photo.name}
      busy={computing}
      zoom={photo.id}
      rulers={away ? null : rulers}
      onDrawn={onDrawn}
      glides={glides}
      // The hand (H, or Space held) moves the view; presses reach nothing else.
      hand={HANDS[lent ?? held] ?? null}
      // Its own layer: what floats over it (the dock) stays over the hand.
      // On a phone the photo stands clear of the ruler beside it.
      className={cn(
        'isolate bg-dots',
        className,
        rulers && 'max-sm:pl-7',
        eyes,
      )}
      style={style}
      overlay={
        // Where things dragged from the Add sheet land.
        <section
          aria-label={t('Photo')}
          data-photo-shown
          className="absolute inset-0"
          // A guide’s line shows it can be taken, where no layer is over it.
          onPointerMove={(event) => {
            const on = event.currentTarget;
            const near =
              event.pointerType === 'mouse' &&
              !Tool &&
              !event.buttons &&
              guideNear(photo, on, flatAt(event), false);
            on.style.cursor = near
              ? 'angle' in near
                ? 'move'
                : near.axis === 'x'
                  ? 'col-resize'
                  : 'row-resize'
              : '';
          }}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes(ADD_DRAG_TYPE)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={onDrop}
        >
          {/*
           * The whole name, wrapped within the photo's width; past the
           * room over the photo (three lines, two on a phone) it scrolls,
           * with a thin scrollbar that says there is more.
           */}
          <p
            data-under-bar={printing || tiled || undefined}
            className="data-under-bar:invisible absolute right-0 bottom-full left-0 m-0 mb-2.5 flex max-h-[3lh] flex-wrap pr-(--name-end,0px) items-baseline gap-x-2.5 overflow-y-auto text-xs leading-tight text-muted-foreground scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent transition-opacity duration-100 in-data-comparing:invisible in-data-full:hidden in-data-turned:hidden in-data-gliding:opacity-0 max-sm:max-h-[2lh] motion-reduce:transition-none"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {photo.name}
            </span>
            {/* Its size once it is known, never the size of a step on the way. */}
            <span
              className={cn(
                'font-mono text-2xs whitespace-nowrap text-faint',
                edit.firstLooking && 'invisible',
              )}
            >
              {frame.width} × {frame.height}
            </span>
          </p>
          {/* Not over another picture that is looked at in its place. */}
          <div className="contents in-data-comparing:invisible in-data-looking:invisible">
            <ClippingMarks photo={photo} away={away} />
            {still || gone ? null : (
              <>
                <TiledRound photo={photo} />
                <PhotoOver photoId={photo.id} />
                <InsideCover photo={photo} />
                <PageMarks photo={photo} />
              </>
            )}
            {still ? null : <DepthOver photo={photo} />}
            {/* On the photo without the mask, too. */}
            <MaskOver photo={photo} away={gone} />
            <PaintedArea photo={photo} away={gone} />
            {still || away ? null : <SpotsOver photo={photo} />}
            <StrokesOver
              photo={photo}
              image={stage.image}
              size={frame}
              away={away}
              painting={
                tool?.group === 'retouch' ||
                (tool?.kind === 'held' && !!tool.paints)
              }
              plain={spots}
            />
            {still || away ? null : <MadeOver photo={photo} />}
            <BentOver
              photo={photo}
              image={stage.image}
              size={frame}
              away={away}
            />
            <SelectionEdge photo={photo} away={away || left} />
            {still ? null : <SelectionSaid photo={photo} />}
            {cropping || still ? null : (
              // The photo itself, where nothing on it is pressed.
              <div
                aria-hidden="true"
                className="absolute inset-0"
                onPointerDown={(event) => {
                  if (Tool || !grabGuide(photo, event)) pressPhoto();
                }}
              />
            )}
            {still || away ? null : (
              <>
                <FocusOver photo={photo} />
                <CountMarks photo={photo} frame={frame} />
                <SampleMarks photo={photo} frame={frame} />
                {inside ? null : <Guides photo={photo} frame={frame} />}
              </>
            )}
            {still || coming || moment ? null : Tool ? (
              <Tool photoId={photo.id} image={ground?.size ?? frame} />
            ) : (
              // biome-ignore lint/a11y/noStaticElementInteractions: a hand's way to what the tool's key and button do
              <div
                className="contents"
                // Twice on a path or a shape: its points; on a text: its letters.
                onDoubleClick={(event) => {
                  if (!typeInSelected(photo.id, event)) editPoints(photo.id);
                }}
                // A handle of the layer selected: it is what is worked on, though
                // a part of the picture is selected too.
                onPointerDownCapture={({ target }) => {
                  const { selection } = photo;
                  const other =
                    target instanceof Element &&
                    target.closest('[data-canvas-picker]');
                  if (selection.kind === 'step' && !other) {
                    lookAt(photo.id, { kind: 'step' });
                  }
                }}
              >
                <StageHandles
                  photo={photo}
                  edit={edit}
                  lab={false}
                  onEmpty={pressPhoto}
                  grabEmpty={(event) => grabGuide(photo, event)}
                />
                <EffectOver photo={photo} />
                <ShadowOver photo={photo} />
                <HorizonOver photo={photo} />
                <PaceOver photo={photo} />
              </div>
            )}
            {still || away || (Tool && !selecting) ? null : (
              <NamedOver photo={photo} />
            )}
            {still || away || (Tool && !typing) ? null : (
              <TextRoomOver photo={photo} />
            )}
          </div>
          {moment ? (
            // biome-ignore lint/a11y/noStaticElementInteractions: a hand's way to what the tool's key and button do
            <div
              className="contents"
              onDoubleClick={(event) => typeInSelected(photo.id, event)}
            >
              <MotionOver photo={photo} />
            </div>
          ) : null}
          {still ? null : <ColorDropper photo={photo} />}
          {still || away ? null : <LayerMarks photo={photo} />}
          {/* What an agent proposes. */}
          <ProposalPreview
            photoId={photo.id}
            pictureClassName="absolute inset-0"
          />
          {/* Over the photo, out of the flow: nothing moves when it shows. */}
          {slow && !long && !typing ? (
            <p
              role="status"
              className={cn(
                'stage-upright pointer-events-none absolute left-1/2 z-10 m-0 flex -translate-x-1/2 items-center gap-2 rounded-full bg-glass px-3 py-1.5 text-xs whitespace-nowrap text-foreground shadow-lg ring-1 ring-border backdrop-blur-xl',
                // What is dragged on the photo is most often in its middle.
                edit.places.length ? 'top-4' : 'top-1/2 -translate-y-1/2',
              )}
            >
              <Spinner
                aria-hidden
                className="size-3.5 motion-reduce:animate-none"
              />
              {status ? t(status) : t('Recalculating…')}
            </p>
          ) : null}
        </section>
      }
    >
      <EyesFilter />
      {/* Off the photo: nothing selected. */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        onPointerDown={() => {
          if (!Tool) selectNothing(photo.id);
        }}
      />
    </ImageStage>
  );
}
