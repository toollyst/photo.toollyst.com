'use client';

import {
  cn,
  PHOTO_KEYS,
  Place,
  placeFilled,
  redoHere,
  SELECT,
  toolCommand,
  toolOf,
  undoHere,
  useHasBack,
  useHeldTool,
  useKeyLabels,
  usePhotoStore,
  usePieces,
  useT,
  useTools,
  useUndonePieces,
} from '@photo/editor';
import { PlusIcon, Redo2Icon, Undo2Icon } from 'lucide-react';
import { Fragment, useRef } from 'react';

import { pressTool } from '../../../shared/lib/photo-layers';
import { dockGroups } from '../../../shared/lib/tool-order';
import { fading, useAside } from '../../../shared/lib/use/use-aside';
import { useBeginner } from '../../../shared/model/stage/beginner';
import {
  BarSeparator,
  BarTile,
  GlassBar,
  notHeld,
} from '../../../shared/ui/glass';
import { toggleAdd } from '../lib/use-dock-keys';

/** Whether a finger has another way (two fingers move the view). */
const mouseOnly = (id: string) => {
  const tool = toolOf(id);
  return tool?.kind === 'held' && !!tool.mouseOnly;
};

/** A tile: taller for a finger, and on a phone a share of the width. */
const TILE =
  'size-[38px] min-w-7 shrink pointer-coarse:h-11 pointer-coarse:w-11 max-sm:h-11 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1';

/**
 * The dock under the photo, in groups past dividers: what points, a tile
 * for each group of tools that makes something (the one it last had in
 * hand) and Add, then Undo and Redo, then what the distribution puts at its
 * end (the AI's orb on desktop). Each has its key in the keymap, as its
 * tooltip says. A finger has no hand tool: two fingers move and zoom the
 * view. On a phone it is a bar along the bottom, its tiles sharing the
 * screen's width.
 */
export function Dock({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const adding = useBeginner((s) => s.sheet === 'add');
  const sheet = useBeginner((s) => s.sheet);
  const held = useHeldTool(photoId);
  const lent = useTools((s) => s.lent);
  const last = useTools((s) => s.last);
  const waiting = usePieces(photoId).length > 0;
  // Points just closed or dropped, which Undo gives back.
  const back = useHasBack(photoId);
  const undone = useUndonePieces(photoId);
  const canUndo = usePhotoStore((s) => !!s.undoStack[photoId]?.length);
  const canRedo = usePhotoStore((s) => !!s.redoStack[photoId]?.length);
  const bar = useRef<HTMLDivElement>(null);
  const aside = useAside(bar);

  const look = (id: string) =>
    cn(
      TILE,
      'aria-pressed:bg-brand/20 aria-pressed:text-foreground',
      mouseOnly(id) && 'pointer-coarse:hidden',
    );

  return (
    <GlassBar
      ref={bar}
      label={t('Tools')}
      data-dock
      className={cn(
        // The smallest windows leave less than it takes.
        'h-[54px] max-w-[calc(100%-1rem)] gap-1 rounded-2xl px-2',
        fading(aside),
        className,
      )}
    >
      {dockGroups(last).map((group) => (
        <Fragment key={group[0].id}>
          {group.map(({ id, name, icon: Icon }) => (
            <BarTile
              key={id}
              label={t(name)}
              shortcut={keyOf(toolCommand(id))}
              pressed={
                id === SELECT
                  ? !sheet && !lent && held === SELECT
                  : (lent ?? held) === id
              }
              icon={<Icon className="size-[18px]" />}
              className={look(id)}
              onClick={() => pressTool(photoId, id)}
            />
          ))}
          <BarSeparator />
        </Fragment>
      ))}
      <BarTile
        label={t('Add')}
        shortcut={keyOf(toolCommand('add'))}
        pressed={adding}
        icon={<PlusIcon className="size-[18px]" />}
        className={look('add')}
        onKeyDown={notHeld}
        onClick={() => toggleAdd(photoId)}
      />
      <BarSeparator />
      <BarTile
        label={t('Undo')}
        shortcut={keyOf(PHOTO_KEYS.undo.id)}
        disabled={!canUndo && !waiting && !back}
        onClick={() => undoHere(photoId)}
        icon={<Undo2Icon className="size-[18px]" />}
        className={TILE}
      />
      <BarTile
        label={t('Redo')}
        shortcut={keyOf(PHOTO_KEYS.redo.id)}
        disabled={!canRedo && !undone}
        onClick={() => redoHere(photoId)}
        icon={<Redo2Icon className="size-[18px]" />}
        className={TILE}
      />
      {placeFilled('dock-end') ? <BarSeparator /> : null}
      <Place name="dock-end" photoId={photoId} />
    </GlassBar>
  );
}
