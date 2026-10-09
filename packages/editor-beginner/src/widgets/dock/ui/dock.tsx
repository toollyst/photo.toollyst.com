'use client';

import {
  cn,
  isModKey,
  isTypingTarget,
  msg,
  Place,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  CropIcon,
  MousePointer2Icon,
  PlusIcon,
  Redo2Icon,
  SlidersHorizontalIcon,
  SparklesIcon,
  TypeIcon,
  Undo2Icon,
} from 'lucide-react';
import { useEffect } from 'react';
import {
  addTextInMiddle,
  openPhotoPanel,
  startCrop,
} from '../../../shared/lib/photo-tools';
import { useBeginner } from '../../../shared/model/beginner';
import { BarSeparator, BarTile, GlassBar } from '../../../shared/ui/glass';

type DockAction = {
  id: 'select' | 'add' | 'text' | 'looks' | 'adjust' | 'crop';
  label: string;
  /** Shown in the tooltip; the dock's keys are these, without ⌘. */
  shortcut?: string;
  icon: typeof PlusIcon;
};

const ACTIONS: DockAction[] = [
  {
    id: 'select',
    label: msg('Select'),
    shortcut: 'V',
    icon: MousePointer2Icon,
  },
  { id: 'add', label: msg('Add'), shortcut: '+', icon: PlusIcon },
  { id: 'text', label: msg('Text'), shortcut: 'T', icon: TypeIcon },
  { id: 'looks', label: msg('Looks'), shortcut: 'L', icon: SparklesIcon },
  { id: 'adjust', label: msg('Adjust'), icon: SlidersHorizontalIcon },
  { id: 'crop', label: msg('Crop'), shortcut: 'C', icon: CropIcon },
];

/** What a key asks the dock for, if anything. */
function actionOf(event: KeyboardEvent): DockAction['id'] | null {
  if (isModKey(event) || event.altKey) return null;
  switch (event.key.toLowerCase()) {
    case 'v':
      return 'select';
    case '+':
    case '=':
      return 'add';
    case 't':
      return 'text';
    case 'l':
      return 'looks';
    case 'c':
      return 'crop';
    default:
      return null;
  }
}

function run(photoId: string, id: DockAction['id']) {
  const view = useBeginner.getState();
  // Every tool puts the hand down.
  view.setHand(false);
  switch (id) {
    case 'select':
      view.setSheet(null);
      view.setPanel(null);
      return;
    case 'add':
    case 'looks':
      view.setPanel(null);
      view.setSheet(view.sheet === id ? null : id);
      return;
    case 'text':
      view.setSheet(null);
      view.setPanel(null);
      addTextInMiddle(photoId);
      return;
    case 'adjust':
      view.setSheet(null);
      openPhotoPanel(photoId, 'adjust');
      return;
    case 'crop':
      view.setSheet(null);
      startCrop(photoId);
      return;
  }
}

/**
 * The dock under the photo: select, add, text, looks, adjust and crop, then
 * Undo and Redo, then what the distribution puts at its end (the AI's orb on
 * desktop). Each has its key, as its tooltip says.
 */
export function Dock({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const sheet = useBeginner((s) => s.sheet);
  const panel = useBeginner((s) => s.panel);
  const hand = useBeginner((s) => s.hand);
  const canUndo = usePhotoStore((s) => !!s.undoStack[photoId]?.length);
  const canRedo = usePhotoStore((s) => !!s.redoStack[photoId]?.length);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      const id = actionOf(event);
      if (!id) return;
      event.preventDefault();
      run(photoId, id);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoId]);

  const pressed = (id: DockAction['id']) =>
    id === 'select'
      ? !sheet && !panel && !hand
      : id === 'add' || id === 'looks'
        ? sheet === id
        : id === 'adjust' || id === 'crop'
          ? !sheet && panel === id
          : false;

  return (
    <GlassBar
      label={t('Tools')}
      className={cn('h-[54px] gap-1 rounded-2xl px-2', className)}
    >
      {ACTIONS.map(({ id, label, shortcut, icon: Icon }) => (
        <BarTile
          key={id}
          label={t(label)}
          shortcut={shortcut}
          pressed={pressed(id)}
          onClick={() => run(photoId, id)}
          icon={<Icon className="size-[18px]" />}
          className="size-[38px] aria-pressed:bg-brand/20 aria-pressed:text-foreground"
        />
      ))}
      <BarSeparator />
      <BarTile
        label={t('Undo')}
        shortcut="⌘Z"
        disabled={!canUndo}
        onClick={() => usePhotoStore.getState().undo(photoId)}
        icon={<Undo2Icon className="size-[18px]" />}
        className="size-[38px]"
      />
      <BarTile
        label={t('Redo')}
        shortcut="⇧⌘Z"
        disabled={!canRedo}
        onClick={() => usePhotoStore.getState().redo(photoId)}
        icon={<Redo2Icon className="size-[18px]" />}
        className="size-[38px]"
      />
      <Place name="dock-end" photoId={photoId} />
    </GlassBar>
  );
}
