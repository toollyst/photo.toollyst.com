'use client';

import {
  AREA_KEYS,
  askExport,
  askMerge,
  askPages,
  askPaste,
  behindModal,
  copyEdits,
  dropPieces,
  finishPieces,
  heldTool,
  isSupportedImage,
  isTypingTarget,
  keyCommand,
  LAYER_KEYS,
  MASK_TOOL,
  maskHeld,
  placePictureFile,
  pressFeature,
  putDown,
  SELECT,
  selectAllHere,
  selectionChanged,
  selectOne,
  toolOf,
  undoPiece,
  useEscape,
  usePhotoStore,
  usePieces,
} from '@photo/editor';
import { useEffect } from 'react';

import { deletePicked } from '../../../features/area-tools';
import { pressWork } from '../../../features/area-work';
import { pointsGone } from '../../../shared/lib/lent-hand';
import { isOnArea } from '../../../shared/model/area-work';
import {
  showColumnForLayer,
  showTab,
  toggleColumn,
  useColumn,
  windowLayout,
} from '../../../shared/model/column';
import { COLUMN_KEY } from '../../../shared/model/column-key';
import { EDITS_KEYS } from '../../../shared/model/edits-keys';
import { selectedLayers } from '../../../shared/model/layer-actions';
import {
  FIND_KEY,
  nameLayerInList,
  RENAME_KEY,
} from '../../../shared/model/layer-list';
import { isAboutArea, lookAtNearest } from '../../../shared/model/looking';
import { flipStageAid } from '../../../shared/model/stage-aid-keys';
import { openFinding } from '../../../widgets/layer-stack';

const NOTHING = { selection: { kind: 'output' } } as const;

/** What the keys for what is selected of the photo run, by their command. */
const AREA_FEATURES = new Map(
  (Object.keys(AREA_KEYS) as (keyof typeof AREA_KEYS)[]).map((feature) => [
    AREA_KEYS[feature].id,
    feature,
  ]),
);

/**
 * Keys and pastes while the editor is open: a pasted picture (JPEG, PNG,
 * WebP) goes on the photo as a layer rather than opening as a photo of its
 * own; anything else (a Photoshop file, a drawing, a HEIC photo, a LUT, a
 * project) is the studio's to open, as on Home. Escape leaves what is
 * going on, one thing a press: what waits to be finished, the tool in hand,
 * then the layer selected; what is selected of the picture stays (⌘D lets
 * it go). Enter finishes what waits. With that, or a tool that selects it,
 * in the column, Delete and ⌘J are never the layer's: Delete takes back the
 * last point, or erases what is selected, and ⌘J puts it on a new layer.
 */
export function useEditorKeys(photoId: string) {
  const waiting = usePieces(photoId).length > 0;
  useEscape('work', () => {
    // Strokes on a mask, or that mend the photo, go in as their tool is put down.
    const tool = heldTool(photoId);
    if (!waiting || tool === MASK_TOOL || toolOf(tool)?.group === 'retouch') {
      return false;
    }
    dropPieces(photoId);
    return true;
  });
  useEscape('tool', () => {
    if (heldTool(photoId) === SELECT) return false;
    putDown(photoId);
    return true;
  });
  useEscape('selection', () => {
    const selection = usePhotoStore.getState().photos[photoId]?.selection;
    if (!selection || selection.kind === 'output') return false;
    selectOne(photoId, { kind: 'output' });
    // Not the photo pressed: what is selected of the picture is still there.
    lookAtNearest(photoId);
    return true;
  });

  // The hand was lent to come back to those points.
  useEffect(() => {
    if (!waiting) pointsGone();
  }, [waiting]);

  // Something else selected: a tool that is for one thing (Crop) is put down.
  const selection = usePhotoStore((s) => s.photos[photoId]?.selection);
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked as the selection changes
  useEffect(() => selectionChanged(photoId), [photoId, selection]);

  useEffect(() => {
    // Before the studio's own paste, which would open it as a new photo.
    const onPaste = (event: ClipboardEvent) => {
      if (usePhotoStore.getState().activeId !== photoId) return;
      const [file] = [...(event.clipboardData?.files ?? [])].filter(
        isSupportedImage,
      );
      if (!file) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const photo = usePhotoStore.getState().photos[photoId];
      if (!photo) return;
      void placePictureFile(photo, file, file.name);
      showColumnForLayer();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (keyCommand(event) === COLUMN_KEY.id && !behindModal()) {
        event.preventDefault();
        toggleColumn(photoId);
        return;
      }
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      const command = keyCommand(event);
      if (command === EDITS_KEYS.copy.id && !behindModal()) {
        event.preventDefault();
        void copyEdits(photoId);
        return;
      }
      if (command === EDITS_KEYS.paste.id && !behindModal()) {
        event.preventDefault();
        askPaste([photoId]);
        return;
      }
      if (command === EDITS_KEYS.export.id && !behindModal()) {
        event.preventDefault();
        askExport([photoId]);
        return;
      }
      if (command === EDITS_KEYS.pages.id && !behindModal()) {
        event.preventDefault();
        askPages([photoId]);
        return;
      }
      if (command === EDITS_KEYS.merge.id && !behindModal()) {
        event.preventDefault();
        askMerge(usePhotoStore.getState().tabs);
        return;
      }
      if (!behindModal() && flipStageAid(photoId, command)) {
        event.preventDefault();
        return;
      }
      if (command === FIND_KEY.id && !behindModal()) {
        event.preventDefault();
        showTab('layers');
        if (windowLayout() === 'phone') useColumn.setState({ stack: true });
        else showColumnForLayer();
        openFinding();
        return;
      }
      if (command === RENAME_KEY.id && !behindModal()) {
        const [id] = selectedLayers(
          usePhotoStore.getState().photos[photoId] ?? NOTHING,
          null,
        );
        if (!id) return;
        event.preventDefault();
        nameLayerInList(photoId, id);
        return;
      }
      const feature = AREA_FEATURES.get(command ?? '');
      if (feature && !behindModal()) {
        event.preventDefault();
        // The app's menu asks for all of it the same way, by the same key.
        if (feature === 'select-all') selectAllHere();
        else if (usePhotoStore.getState().photos[photoId]?.area) {
          void pressFeature(photoId, feature);
        }
        return;
      }
      if (event.key !== 'Enter' || !waiting) return;
      // A button's Enter presses it; the stage's own is none.
      if (
        event.target instanceof Element &&
        event.target.closest('button, a')?.matches(':not([data-area-stage])')
      ) {
        return;
      }
      event.preventDefault();
      const tool = toolOf(heldTool(photoId));
      if (tool?.kind === 'held' && tool.keeps) finishPieces(photoId);
      else putDown(photoId);
    };
    // Before the layers' own keys: it isn't the layer that is worked on.
    const onAreaKey = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || behindModal()) return;
      const command = keyCommand(event);
      const back = event.key === 'Backspace' || event.key === 'Delete';
      const erases = back || command === LAYER_KEYS.delete.id;
      // The part of the mask picked, never its layer, nor what is selected.
      if (erases && maskHeld(photoId)) {
        event.preventDefault();
        if (heldTool(photoId) !== MASK_TOOL && waiting) undoPiece(photoId);
        else if (!event.repeat) deletePicked(photoId);
        return;
      }
      if (!erases && command !== LAYER_KEYS.duplicate.id) return;
      const tool = toolOf(heldTool(photoId));
      // The last point of what is being drawn, never the layer.
      if (back && waiting && tool?.kind === 'held' && tool.keeps) {
        event.preventDefault();
        undoPiece(photoId);
        return;
      }
      const selecting = tool?.group === 'area';
      if (!selecting && !isAboutArea(photoId)) return;
      // A tool that selects, and nothing selected: the layer's, as ever.
      const { area } = usePhotoStore.getState().photos[photoId] ?? {};
      if (!erases && !area) return;
      event.preventDefault();
      if (waiting) return;
      // Held down, it is one press.
      if (event.repeat || !isOnArea(photoId)) return;
      pressWork(photoId, erases ? 'erase' : 'layer');
    };
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('keydown', onAreaKey, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('paste', onPaste, true);
      document.removeEventListener('keydown', onAreaKey, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [photoId, waiting]);
}
