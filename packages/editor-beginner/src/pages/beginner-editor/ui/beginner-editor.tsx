'use client';

import {
  cn,
  type Photo,
  useLayerShortcuts,
  usePhotoStore,
} from '@photo/editor';
import { AllSettingsSheet } from '../../../features/all-settings';
import { ImageSizeDialog } from '../../../features/image-size';
import { useZoomKeys, ZoomBar } from '../../../features/view-zoom';
import { useLayout, useWindowWidth } from '../../../shared/lib/use-layout';
import { AddSheet } from '../../../widgets/add-sheet';
import { BeginnerStage } from '../../../widgets/beginner-stage';
import { Column, ColumnButton, useColumnShown } from '../../../widgets/column';
import { Dock, DockBar } from '../../../widgets/dock';
import { ExportButton } from '../../../widgets/export-sheet';
import { LayerStack } from '../../../widgets/layer-stack';
import {
  PhotoStrip,
  StripButton,
  useStripShown,
} from '../../../widgets/photo-strip';
import { TopBar } from '../../../widgets/top-bar';
import { useColumnRoom, useForgetShut } from '../lib/use-column-room';
import { useEditorKeys } from '../lib/use-editor-keys';
import { useSteadyPhoto } from '../lib/use-steady-photo';
import { useTellSizesNotDrawn } from '../lib/use-tell-sizes-not-drawn';
import '../model/bars';
import '../model/parts';
import '../model/tools';

export type BeginnerEditorProps = {
  photoId: string;
  /**
   * Room on the top bar's left for the window's own buttons (the desktop
   * app's traffic lights), in CSS px.
   */
  inset?: number;
  className?: string;
};

/**
 * The Beginner editor for one photo: the top bar, the photo on its dot
 * grid over a small dock, and on the right the column with all of what is
 * selected (its layers, tools and values), so nothing covers the photo and
 * it never moves for what is set. Every change is the editor's own edit
 * (`@photo/doc`), the one an agent makes too.
 *
 * On a tablet held up, what is set still rises over the dock or beside the
 * item (`Around`).
 *
 * On a phone, everything for the hand is at the bottom, under the photo:
 * the dock across the screen, the layers as a strip over it, and the
 * selection's bar over that (never beside the item, where a finger is).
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
  useZoomKeys(photoId);
  useTellSizesNotDrawn(photoId);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const next = usePhotoStore((s) => (coming ? s.photos[coming] : undefined));
  const layout = useLayout();
  const windowWidth = useWindowWidth();
  const beside = layout === 'wide';
  const shown = useColumnShown(photoId, windowWidth) && beside;
  const strip = useStripShown() && beside;
  useColumnRoom(shown ? windowWidth : null, strip);
  useForgetShut(photoId);
  if (!photo) return null;

  return (
    <div
      // Two quick taps on Undo or a tile never zoom the page (iOS).
      className={cn(
        'flex min-h-0 flex-1 touch-manipulation flex-col bg-background font-studio text-foreground',
        className,
      )}
    >
      <TopBar
        photoId={photoId}
        inset={inset}
        actions={<ExportButton photoId={photoId} />}
        {...(beside
          ? {
              tight: windowWidth < 800,
              view: (
                <>
                  <StripButton photoId={current} />
                  <ZoomBar
                    photoId={photoId}
                    className="-mx-1.5 bg-transparent p-0 shadow-none ring-0 backdrop-blur-none pointer-coarse:hidden"
                  />
                </>
              ),
              end: <ColumnButton photoId={photoId} windowWidth={windowWidth} />,
            }
          : {})}
      />
      <div className="flex min-h-0 flex-1">
        <div className="@container relative flex min-h-0 min-w-0 flex-1 flex-col">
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
                beside={beside}
                still={!!next}
                onDrawn={each === next ? drawn : undefined}
                className={strip ? 'pb-42' : undefined}
              />
            </div>
          ))}
          {beside ? (
            <Dock
              photoId={photoId}
              beside
              className={cn(
                'absolute left-1/2 -translate-x-1/2',
                strip ? 'bottom-23' : 'bottom-5',
              )}
            />
          ) : (
            <Around photo={photo} />
          )}
          {strip ? (
            <PhotoStrip
              photoId={current}
              className="absolute inset-x-0 bottom-0"
            />
          ) : null}
          <AddSheet photoId={photoId} />
        </div>
        {shown ? (
          <Column photo={photo} windowWidth={windowWidth} layers={LayerStack} />
        ) : null}
      </div>
      {beside ? null : <AllSettingsSheet photo={photo} />}
      <ImageSizeDialog photoId={photoId} />
    </div>
  );
}

/**
 * What stands round the photo without the column (a phone, a tablet held
 * up): the layers, the dock with what rises over it, and the view.
 */
function Around({ photo }: { photo: Photo }) {
  return (
    <>
      <LayerStack
        photo={photo}
        className="absolute top-4 left-4 max-h-[calc(100%-112px)] max-sm:inset-x-4 max-sm:top-auto max-sm:bottom-[78px]"
      />
      <Dock
        photoId={photo.id}
        className="absolute bottom-5 left-1/2 -translate-x-1/2 max-sm:inset-x-4 max-sm:bottom-4 max-sm:translate-x-0 max-sm:justify-between"
      />
      {/*
        A tool's settings, where Looks and Adjust rise: 16 px over the
        dock. On a phone, every bar is here, over the layer strip.
      */}
      <DockBar
        photo={photo}
        className="absolute bottom-[90px] left-1/2 z-20 -translate-x-1/2 max-sm:bottom-[134px] max-sm:inset-x-4 max-sm:w-auto max-sm:max-w-none max-sm:translate-x-0"
      />
      {/*
        The view in the bottom-right corner, level with the dock; on a
        stage too narrow for both side by side (the dock with the AI's
        orb is about 430 px, this bar 190), just above its line; on a
        phone-wide window, at the top, clear of the strip and the bars.
        None for a finger: two fingers zoom.
      */}
      <ZoomBar
        photoId={photo.id}
        className="absolute right-5 bottom-[86px] @min-[56rem]:bottom-[25px] max-sm:top-3 max-sm:right-4 max-sm:bottom-auto pointer-coarse:hidden"
      />
    </>
  );
}
