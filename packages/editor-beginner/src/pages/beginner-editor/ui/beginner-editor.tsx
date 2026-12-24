'use client';

import { cn, useLayerShortcuts, usePhotoStore } from '@photo/editor';
import { AllSettingsSheet } from '../../../features/all-settings';
import { ImageSizeDialog } from '../../../features/image-size';
import { useZoomKeys, ZoomBar } from '../../../features/view-zoom';
import { AddSheet } from '../../../widgets/add-sheet';
import { BeginnerStage } from '../../../widgets/beginner-stage';
import { Dock, DockBar } from '../../../widgets/dock';
import { ExportButton } from '../../../widgets/export-sheet';
import { LayerStack } from '../../../widgets/layer-stack';
import { TopBar } from '../../../widgets/top-bar';
import { useEditorKeys } from '../lib/use-editor-keys';
import { useTellSizesNotDrawn } from '../lib/use-tell-sizes-not-drawn';
import '../model/bars';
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
 * grid with the bar beside the selection, the layer stack, the dock (Looks,
 * Adjust and Crop rise over it), and the Add, Export and All settings
 * sheets. Every change is the
 * editor's own edit (`@photo/doc`), the one an agent makes too.
 *
 * On a phone, everything for the hand is at the bottom, under the photo:
 * the dock across the screen, the layers as a strip over it, and the
 * selection's bar over that (never beside the item, where a finger is).
 */
export function BeginnerEditor({
  photoId,
  inset,
  className,
}: BeginnerEditorProps) {
  useLayerShortcuts(photoId, true);
  useEditorKeys(photoId);
  useZoomKeys(photoId);
  useTellSizesNotDrawn(photoId);
  const photo = usePhotoStore((s) => s.photos[photoId]);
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
      />
      <div className="@container relative flex min-h-0 flex-1 flex-col">
        <BeginnerStage photo={photo} />
        <LayerStack
          photo={photo}
          className="absolute top-4 left-4 max-h-[calc(100%-112px)] max-sm:inset-x-4 max-sm:top-auto max-sm:bottom-[78px]"
        />
        <Dock
          photoId={photoId}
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
          photoId={photoId}
          className="absolute right-5 bottom-[86px] @min-[56rem]:bottom-[25px] max-sm:top-3 max-sm:right-4 max-sm:bottom-auto pointer-coarse:hidden"
        />
        <AddSheet photoId={photoId} />
      </div>
      <AllSettingsSheet photo={photo} />
      <ImageSizeDialog photoId={photoId} />
    </div>
  );
}
