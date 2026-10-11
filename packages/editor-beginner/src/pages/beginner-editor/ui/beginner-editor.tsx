'use client';

import { cn, useLayerShortcuts, usePhotoStore } from '@photo/editor';

import { useZoomKeys, ZoomBar } from '../../../features/view-zoom';

import { AddSheet } from '../../../widgets/add-sheet';
import { AllSettings } from '../../../widgets/all-settings';
import { BeginnerStage } from '../../../widgets/beginner-stage';
import { Dock, DockBar } from '../../../widgets/dock';
import { ExportButton } from '../../../widgets/export-sheet';
import { LayerStack } from '../../../widgets/layer-stack';
import { TopBar } from '../../../widgets/top-bar';
import { useEditorKeys } from '../lib/use-editor-keys';
import '../model/bars';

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
 * editor's own edit, as Pro makes it.
 */
export function BeginnerEditor({
  photoId,
  inset,
  className,
}: BeginnerEditorProps) {
  useLayerShortcuts(photoId, true);
  useEditorKeys(photoId);
  useZoomKeys(photoId);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  if (!photo) return null;

  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col bg-background font-studio text-foreground',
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
          className="absolute top-4 left-4 max-h-[calc(100%-112px)]"
        />
        <Dock
          photoId={photoId}
          className="absolute bottom-5 left-1/2 -translate-x-1/2"
        />
        {/* A tool's settings, where Looks and Adjust rise: 16 px over the dock. */}
        <DockBar
          photo={photo}
          className="absolute bottom-[90px] left-1/2 z-20 -translate-x-1/2"
        />
        {/*
          The view in the bottom-right corner, level with the dock; on a
          stage too narrow for both side by side (the dock with the AI's
          orb is about 430 px, this bar 190), just above its line.
        */}
        <ZoomBar
          photoId={photoId}
          className="absolute right-5 bottom-[86px] @min-[56rem]:bottom-[25px]"
        />
        <AddSheet photoId={photoId} />
      </div>
      <AllSettings photo={photo} />
    </div>
  );
}
