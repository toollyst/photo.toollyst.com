'use client';

import {
  cn,
  type LookWithout,
  LookWithoutContext,
  useLayerShortcuts,
  usePhotoStore,
} from '@photo/editor';
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';

import { startMaskSession } from '../../../features/area-tools';
import { AreaWorkSaid } from '../../../features/area-work';
import {
  BESIDE_KEY,
  BesideStage,
  useBeside,
  useBesideKeys,
} from '../../../features/beside';
import {
  CompareBar,
  CompareButton,
  LookSaid,
  useCompareKeys,
} from '../../../features/compare';
import { SheetDialog } from '../../../features/data-sheet';
import {
  GraphSheetLarge,
  LARGE_SHEET,
  useLargeSheetOf,
} from '../../../features/graph-part';
import { ImageSizeDialog } from '../../../features/image-size';
import { LibraryNews } from '../../../features/library-news';
import { LutFromPhotoDialog } from '../../../features/lut-browser';
import {
  MotionButton,
  MotionPanel,
  useMotion,
  useMotionKeys,
} from '../../../features/motion';
import { PatternBar } from '../../../features/patterns';
import {
  PrintBar,
  PrintButton,
  usePrintKeys,
  usePrintView,
} from '../../../features/print-preview';
import {
  closeSecond,
  LeaveFull,
  LightsOut,
  SCREEN_KEYS,
  SecondScreen,
  useScreenKeys,
  useScreens,
} from '../../../features/screens';
import {
  PrintSizeDialog,
  SeenBar,
  useSeenKeys,
  ViewsButton,
} from '../../../features/seen-as';
import {
  BARE,
  TurnBar,
  useZoomKeys,
  ZoomBar,
  ZoomButton,
} from '../../../features/view-zoom';
import { fading, useAside } from '../../../shared/lib/use/use-aside';
import { useLayout, useWindowWidth } from '../../../shared/lib/use/use-layout';
import {
  columnWidth,
  startsFolded,
  useColumn,
} from '../../../shared/model/column';
import { holdWithout } from '../../../shared/model/stage/looks';
import { LongLayerPill } from '../../../shared/ui/long-layer';
import { RecordingPill } from '../../../widgets/action-recording';
import { AddSheet } from '../../../widgets/add-sheet';
import { BeginnerStage, FindingPill } from '../../../widgets/beginner-stage';
import {
  BELOW,
  Column,
  ColumnBelow,
  ColumnButton,
  PhoneRow,
  useColumnShown,
  useSheetShown,
  ValueSheet,
} from '../../../widgets/column';
import { Dock, useDockKeys } from '../../../widgets/dock';
import { ExportButton } from '../../../widgets/export-sheet';
import { FindButton, Finder } from '../../../widgets/finder';
import {
  PhotoStrip,
  StripButton,
  TogetherPill,
  useStripShown,
} from '../../../widgets/photo-strip';
import { TopBar } from '../../../widgets/top-bar';
import { useCopyPaste } from '../lib/use-copy-paste';
import { useEditorKeys } from '../lib/use-editor-keys';
import { useSaidRoom, useToolChanges } from '../lib/use-said-room';
import { useSteadyPhoto } from '../lib/use-steady-photo';
import { useTellSizesNotDrawn } from '../lib/use-tell-sizes-not-drawn';
import '../model/forms';
import '../model/parts';
import '../model/presses';
import '../model/tools';
import '../model/words';
import { PhotoColors } from '../../../shared/ui/color/photo-colors';
import { LayersAndHistory, PhoneLayers } from './layers-and-history';

/** The photos' strip along the stage's bottom (`h-18`), in px. */
const STRIP = 72;
/** What stays under the photo on a phone: the dock (`h-20`), the row (`h-13`), and a little air. */
const PHONE_FLOOR = 80 + 52 + 14;
/** The timeline or the frames under the photo (`h-56`). */
const MOTION = 224;
/** Between a phone's photo and its sheet. */
const OVER_SHEET = 16;

/** A value's name held down: the photo without it. */
const lookWithout: LookWithout = ({ photoId, reset }, name) =>
  holdWithout(photoId, reset(), name);

/** A phone's row and dock over the stage's bottom, out of the way of a drag there. */
function PhoneFloor({
  inert,
  children,
}: {
  inert: boolean;
  children: ReactNode;
}) {
  const floor = useRef<HTMLDivElement>(null);
  const aside = useAside(floor);
  return (
    <div
      ref={floor}
      data-phone-floor
      inert={inert}
      className={cn('absolute inset-x-0 bottom-0 flex flex-col', fading(aside))}
    >
      {children}
    </div>
  );
}

/** Apart from the editor, which its look through the layers would draw again. */
function SizesNotDrawn({ photoId }: { photoId: string }) {
  useTellSizesNotDrawn(photoId);
  return null;
}

export type BeginnerEditorProps = {
  photoId: string;
  /**
   * Room on the top bar's left for the window's own buttons (the desktop
   * app's traffic lights), in CSS px.
   */
  inset?: number;
  className?: string;
};

/** The ways to see the photo that are about the window. */
const MORE_VIEWS = [BESIDE_KEY, ...Object.values(SCREEN_KEYS)];

/** Two photos stand side by side in this much room, in px; in less, one over the other. */
const TWO = 680;

/**
 * The Beginner editor for one photo: the top bar, the photo on its dot
 * grid over a small dock, and the column with all of what is selected (its
 * layers, tools and values) on the right, or under the photo in a window
 * taller than wide. Nothing that is always there covers the photo, and it
 * never moves for what is set. Every change is the editor's own edit
 * (`@photo/doc`), the one an agent makes too.
 *
 * On a phone everything for the hand is at the bottom, under the photo: the
 * dock across the screen, a row over it (the layers, what is selected, the
 * photo's tools, or the options of the one in hand), and the values in a
 * sheet that rises over both, the photo moving up out of its way.
 */
export function BeginnerEditor({
  photoId: current,
  inset,
  className,
}: BeginnerEditorProps) {
  // On the way to another photo, all of it is still the one before.
  const { shown: photoId, coming, drawn } = useSteadyPhoto(current);
  useLayerShortcuts(photoId, true);
  useEditorKeys(photoId);
  useDockKeys(photoId);
  useCopyPaste(photoId);
  useZoomKeys(photoId);
  useCompareKeys(photoId);
  useBesideKeys(photoId);
  useScreenKeys(photoId);
  useSeenKeys(photoId);
  // Gone with the editor, not with the photo in it.
  useEffect(() => closeSecond, []);
  const full = useScreens((s) => s.full);
  usePrintKeys(photoId);
  useMotionKeys(photoId);
  useToolChanges(photoId);
  useEffect(() => startMaskSession(photoId), [photoId]);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  usePrintView(photo);
  const next = usePhotoStore((s) => (coming ? s.photos[coming] : undefined));
  const layout = useLayout();
  const phone = layout === 'phone';
  const windowWidth = useWindowWidth();
  const column =
    useColumnShown(photoId, startsFolded(layout, windowWidth)) &&
    !phone &&
    !full;
  const width = useColumn((s) => s.width);
  const strip = useStripShown() && !full;
  const moves = useMotion((s) => s.on) && !full;
  const sheet = useSheetShown(photoId) && phone && !moves && !full;
  const [sheetHeight, setSheetHeight] = useState(0);
  const numbers = !!useLargeSheetOf(photo);
  const floor = full
    ? 0
    : !phone
      ? (strip ? STRIP : 0) + (numbers ? LARGE_SHEET : 0)
      : moves
        ? OVER_SHEET
        : sheet
          ? sheetHeight + OVER_SHEET
          : PHONE_FLOOR;
  const right =
    column && layout === 'wide' ? columnWidth(width, windowWidth) : 0;
  // Beside, where both are wide enough for it; else over it.
  const share = useBeside((s) => s.share);
  const beside = useBeside((s) => s.of !== null) && !phone;
  const across = layout === 'wide' && windowWidth - right >= TWO;
  useSaidRoom(
    {
      right,
      left: beside && across ? Math.round((windowWidth - right) * share) : 0,
      below:
        (column && layout === 'upright' ? BELOW : 0) + (moves ? MOTION : 0),
      floor,
    },
    { width: windowWidth, phone },
  );
  if (!photo) return null;

  return (
    <LookWithoutContext value={lookWithout}>
      <SizesNotDrawn photoId={photoId} />
      <PhotoColors photo={photo}>
        <div
          data-full={full || undefined}
          // Two quick taps on Undo or a tile never zoom the page (iOS).
          className={cn(
            'flex min-h-0 flex-1 touch-manipulation flex-col bg-background font-studio text-foreground',
            className,
          )}
        >
          {full ? null : (
            <TopBar
              photoId={photoId}
              inset={inset}
              actions={<ExportButton photoId={photoId} />}
              tight={windowWidth < 880}
              view={
                <>
                  {phone ? null : <StripButton photoId={current} />}
                  {phone ? (
                    <ZoomButton
                      photoId={photoId}
                      className="-mx-1.5 pointer-coarse:hidden"
                    />
                  ) : (
                    <ZoomBar
                      photoId={photoId}
                      className={cn(BARE, '-mx-1.5 p-0 pointer-coarse:hidden')}
                    />
                  )}
                  <span className="-mx-1.5 flex gap-0.5">
                    <CompareButton photoId={photoId} />
                    {phone ? null : (
                      <ViewsButton photo={photo} more={MORE_VIEWS} />
                    )}
                    {phone ? null : <PrintButton photoId={photoId} />}
                    <MotionButton />
                  </span>
                </>
              }
              find={<FindButton />}
              end={
                phone ? null : <ColumnButton photoId={photoId} shown={column} />
              }
            />
          )}
          <div
            className={cn(
              'flex min-h-0 flex-1',
              layout === 'upright' && 'flex-col',
            )}
          >
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div
                className={cn(
                  'flex min-h-0 min-w-0 flex-1',
                  !across && 'flex-col',
                )}
              >
                {beside ? (
                  <BesideStage
                    photo={photo}
                    across={across}
                    className={full ? 'p-4' : 'px-6 pt-16'}
                    style={
                      full
                        ? undefined
                        : { paddingBottom: across ? 96 + floor : 24 }
                    }
                  />
                ) : null}
                <div
                  className={cn(
                    '@container relative flex min-h-0 min-w-0 flex-1 flex-col',
                    // The sheet goes under the screen's edge.
                    phone && 'overflow-hidden',
                  )}
                >
                  {/*
                   * The photo coming is drawn out of sight, in the same place, and
                   * keeps its element as it takes over.
                   */}
                  {(next ? [photo, next] : [photo]).map((each) => (
                    <div
                      key={each.id}
                      inert={each === next}
                      className={cn(
                        'flex min-h-0 flex-col',
                        each === next ? 'invisible absolute inset-0' : 'flex-1',
                      )}
                    >
                      <BeginnerStage
                        photo={each}
                        still={!!next}
                        glides={phone}
                        onDrawn={each === next ? drawn : undefined}
                        // The open photos’ row lies over the top of a phone’s stage.
                        rulerTop={phone && strip ? 48 : 0}
                        className={
                          phone
                            ? cn(
                                'px-4',
                                full ? 'pt-4' : strip ? 'pt-22' : 'pt-10',
                              )
                            : full
                              ? 'p-4'
                              : 'px-6 pt-16'
                        }
                        style={
                          {
                            paddingBottom: full
                              ? 16
                              : phone
                                ? floor
                                : 96 + floor,
                            // Clear of the button that brings the strip back.
                            '--name-end': phone && !strip ? '3rem' : undefined,
                          } as CSSProperties
                        }
                      />
                    </div>
                  ))}
                  {phone && !strip && !full ? (
                    // Where the strip's own button was, which hid it.
                    <div className="absolute top-0 right-2 z-10 flex">
                      <StripButton photoId={current} />
                    </div>
                  ) : null}
                  {strip ? (
                    <PhotoStrip
                      photoId={current}
                      at={phone ? 'top' : 'bottom'}
                      className={cn(
                        'absolute inset-x-0',
                        phone ? 'top-0' : 'bottom-0',
                      )}
                    />
                  ) : null}
                  {/* What goes on, off the photo at any zoom: one over the other when both do. */}
                  <div
                    className={cn(
                      'absolute grid justify-items-center gap-1',
                      phone && !strip
                        ? // Beside the button that brings the strip back.
                          'pointer-events-none inset-x-0 top-0.5 pr-14 pl-2 *:pointer-events-auto'
                        : cn(
                            'left-1/2 -translate-x-1/2',
                            phone ? 'top-12.5' : 'top-2',
                          ),
                    )}
                  >
                    <RecordingPill />
                    <TogetherPill />
                    <FindingPill photoId={photoId} />
                    <LongLayerPill photoId={photoId} />
                    <LookSaid photo={photo} />
                    <TurnBar photoId={photoId} />
                    <SeenBar photo={photo} />
                    <CompareBar photo={photo} />
                    <PrintBar photo={photo} />
                    <PatternBar photo={photo} />
                    <LibraryNews photo={photo} />
                  </div>
                  {full ? (
                    <LeaveFull />
                  ) : phone && moves ? null : phone ? (
                    <>
                      {/* Under the sheet, out of the keyboard's way too. */}
                      <PhoneFloor inert={sheet}>
                        <PhoneRow photo={photo} layers={PhoneLayers} />
                        <Dock
                          photoId={photoId}
                          className="h-20 max-w-none items-start rounded-none border-t bg-sidebar px-2.5 pt-2 shadow-none ring-0 backdrop-blur-none"
                        />
                      </PhoneFloor>
                      <ValueSheet photo={photo} onHeight={setSheetHeight} />
                    </>
                  ) : (
                    <Dock
                      photoId={photoId}
                      className={cn(
                        'absolute left-1/2 -translate-x-1/2',
                        strip ? 'bottom-23' : 'bottom-5',
                      )}
                    />
                  )}
                  <AddSheet photoId={photoId} />
                  <Finder photoId={photoId} />
                  <GraphSheetLarge
                    photo={photo}
                    className={strip ? 'bottom-41' : 'bottom-23'}
                  />
                </div>
              </div>
              {moves ? <MotionPanel photo={photo} className="h-56" /> : null}
            </div>
            {!column ? null : layout === 'wide' ? (
              <Column
                photo={photo}
                windowWidth={windowWidth}
                top={LayersAndHistory}
              />
            ) : (
              <ColumnBelow photo={photo} top={LayersAndHistory} />
            )}
          </div>
          <ImageSizeDialog photoId={photoId} />
          <SheetDialog photoId={photoId} />
          <LightsOut />
          <PrintSizeDialog photo={photo} />
          <LutFromPhotoDialog photoId={photoId} />
          <SecondScreen photo={photo} />
          <AreaWorkSaid />
        </div>
      </PhotoColors>
    </LookWithoutContext>
  );
}
