'use client';

import {
  cn,
  isTypingTarget,
  type KeyCommand,
  keyCommand,
  msg,
  PHOTO_KEYS,
  type Photo,
  Place,
  placeFilled,
  useKeyLabels,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import {
  CropIcon,
  HandIcon,
  MousePointer2Icon,
  PlusIcon,
  Redo2Icon,
  SlidersHorizontalIcon,
  TypeIcon,
  Undo2Icon,
} from 'lucide-react';
import {
  type ComponentType,
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { AdjustPop } from '../../../features/adjust-pop';
import { CropPop } from '../../../features/crop-pop';
import {
  addTextInMiddle,
  closePop,
  openPop,
  togglePop,
} from '../../../shared/lib/photo-layers';
import {
  type DockPop,
  useBeginner,
} from '../../../shared/model/stage/beginner';
import { BarSeparator, BarTile, GlassBar } from '../../../shared/ui/glass';

type DockAction = {
  id: 'select' | 'hand' | 'add' | 'text' | 'adjust' | 'crop';
  label: string;
  icon: typeof PlusIcon;
};

/** The dock's tools, in groups apart: pointing (select, the hand), then making. */
const GROUPS: DockAction[][] = [
  [
    { id: 'select', label: msg('Select'), icon: MousePointer2Icon },
    { id: 'hand', label: msg('Hand tool'), icon: HandIcon },
  ],
  [
    { id: 'add', label: msg('Add'), icon: PlusIcon },
    { id: 'text', label: msg('Text'), icon: TypeIcon },
    { id: 'adjust', label: msg('Adjust'), icon: SlidersHorizontalIcon },
    { id: 'crop', label: msg('Crop'), icon: CropIcon },
  ],
];

const ACTIONS = GROUPS.flat();

/** The keys each tool has by default, without ⌘; Adjust waits for one. */
const DEFAULT_KEYS: Record<DockAction['id'], string[]> = {
  select: ['v'],
  hand: ['h'],
  add: ['='],
  text: ['t'],
  adjust: [],
  crop: ['c'],
};

/** The dock's tools as commands in the keymap (Settings › Keys), in its order. */
export const DOCK_KEYS: KeyCommand[] = ACTIONS.map(({ id, label }) => ({
  id: `tool.${id}`,
  what: label,
  keys: DEFAULT_KEYS[id],
}));

/** The tool of each command. */
const TOOL_OF = new Map(ACTIONS.map(({ id }) => [`tool.${id}`, id]));

/** What a key asks the dock for, if anything. */
function actionOf(event: KeyboardEvent): DockAction['id'] | null {
  const id = keyCommand(event);
  return (id && TOOL_OF.get(id)) || null;
}

function run(photoId: string, id: DockAction['id']) {
  const view = useBeginner.getState();
  // The hand is picked up or put down, and leaves the rest as it is.
  if (id === 'hand') {
    view.setHand(!view.hand);
    return;
  }
  // Every other tool puts the hand down.
  view.setHand(false);
  if (isPop(id)) {
    togglePop(photoId, id);
    return;
  }
  // Any other tool closes what is open over the dock.
  closePop(photoId);
  switch (id) {
    case 'select':
      view.setSheet(null);
      view.setPanel(null);
      return;
    case 'add':
      view.setPanel(null);
      view.setSheet(view.sheet === id ? null : id);
      return;
    case 'text':
      view.setSheet(null);
      view.setPanel(null);
      addTextInMiddle(photoId);
      return;
  }
}

const isPop = (id: DockAction['id']): id is DockPop =>
  id === 'adjust' || id === 'crop';

/** What each tool opens over the dock. */
const POPS: Record<DockPop, ComponentType<{ photo: Photo }>> = {
  adjust: AdjustPop,
  crop: CropPop,
};

/** A tool's tile: taller for a finger, and on a phone a share of the width. */
const TILE =
  'size-[38px] pointer-coarse:h-11 pointer-coarse:w-11 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1';

/** The glass a popover over the dock is made of, rising from its icon. */
const POP_GLASS =
  'w-auto max-w-[calc(100vw-32px)] gap-0 overflow-visible rounded-3xl bg-glass px-4 pt-3.5 pb-3 text-foreground shadow-2xl ring-1 ring-border backdrop-blur-[40px] backdrop-saturate-[1.8] data-open:duration-300 data-open:ease-[cubic-bezier(0.2,0.9,0.25,1.12)] data-[side=top]:slide-in-from-bottom-2 motion-reduce:animate-none';

/**
 * The popover's point, down to the icon it rises from: in the middle, or
 * over the icon when the popover moved over to stay on a narrow screen.
 */
function PopArrow({ pop }: { pop: DockPop }) {
  const ref = useRef<SVGSVGElement>(null);
  const [left, setLeft] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const popup = ref.current?.parentElement;
      const icon = document.querySelector(`[data-dock-pop="${pop}"]`);
      if (!popup || !icon) return;
      const from = popup.getBoundingClientRect();
      const to = icon.getBoundingClientRect();
      // Kept off the popover's rounded corners.
      const x = Math.min(
        Math.max(to.left + to.width / 2 - from.left, 30),
        from.width - 30,
      );
      setLeft(Math.abs(x - from.width / 2) < 1 ? null : x);
    };
    measure();
    // Again once it has risen: it grows into place.
    const popup = ref.current?.parentElement;
    popup?.addEventListener('animationend', measure);
    window.addEventListener('resize', measure);
    return () => {
      popup?.removeEventListener('animationend', measure);
      window.removeEventListener('resize', measure);
    };
  }, [pop]);
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      width="26"
      height="11"
      viewBox="0 0 26 11"
      style={left === null ? undefined : { left }}
      className="absolute top-full left-1/2 -mt-px -ml-[13px] fill-glass"
    >
      <path d="M0 0h26c-4 0-6.4 1.8-8.7 5.1l-2.1 3.2a2.6 2.6 0 0 1-4.4 0L8.7 5.1C6.4 1.8 4 0 0 0z" />
    </svg>
  );
}

/**
 * The dock under the photo, in groups past dividers: select and the hand
 * (it moves the view), then add, text, adjust and crop, then Undo and
 * Redo, then what the distribution puts at its end (the AI's orb on
 * desktop). Each has its key in the keymap, as its tooltip says. Adjust and Crop
 * open a popover right above their icon, one at a time. A finger has no
 * hand tool: two fingers move and zoom the view. Taller tiles for a
 * finger; on a phone the tiles share the screen's width.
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
  const sheet = useBeginner((s) => s.sheet);
  const panel = useBeginner((s) => s.panel);
  const pop = useBeginner((s) => s.pop);
  const hand = useBeginner((s) => s.hand || s.spaceHand);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const canUndo = usePhotoStore((s) => !!s.undoStack[photoId]?.length);
  const canRedo = usePhotoStore((s) => !!s.redoStack[photoId]?.length);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      const id = actionOf(event);
      if (!id) return;
      event.preventDefault();
      // A held H would pick the hand up and put it down again and again.
      if (id === 'hand' && event.repeat) return;
      run(photoId, id);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoId]);

  const pressed = (id: DockAction['id']) =>
    id === 'select'
      ? !sheet && !panel && !pop && !hand
      : id === 'hand'
        ? hand
        : id === 'add'
          ? sheet === id
          : isPop(id)
            ? pop === id
            : false;

  return (
    <GlassBar
      label={t('Tools')}
      data-dock
      className={cn('h-[54px] gap-1 rounded-2xl px-2', className)}
    >
      {GROUPS.map((group, index) => (
        <Fragment key={group[0]?.id}>
          {index > 0 ? <BarSeparator /> : null}
          {group.map(({ id, label, icon: Icon }) => {
            const tile = {
              label: t(label),
              shortcut: keyOf(`tool.${id}`),
              pressed: pressed(id),
              icon: <Icon className="size-[18px]" />,
              className: cn(
                TILE,
                'aria-pressed:bg-brand/20 aria-pressed:text-foreground',
                id === 'hand' && 'pointer-coarse:hidden',
              ),
            };
            if (!isPop(id)) {
              return (
                <BarTile key={id} {...tile} onClick={() => run(photoId, id)} />
              );
            }
            const Pop = POPS[id];
            return (
              <Popover
                key={id}
                open={pop === id}
                onOpenChange={(open, details) => {
                  // It stays while the photo is worked on: its icon, Escape or
                  // another tool closes it.
                  if (details.reason === 'outside-press') return;
                  if (open) openPop(photoId, id);
                  else closePop(photoId);
                }}
              >
                <PopoverTrigger
                  render={<BarTile {...tile} data-dock-pop={id} />}
                />
                <PopoverContent
                  side="top"
                  sideOffset={16}
                  aria-label={t(label)}
                  className={POP_GLASS}
                >
                  {photo ? <Pop photo={photo} /> : null}
                  <PopArrow pop={id} />
                </PopoverContent>
              </Popover>
            );
          })}
        </Fragment>
      ))}
      <BarSeparator />
      <BarTile
        label={t('Undo')}
        shortcut={keyOf(PHOTO_KEYS.undo.id)}
        disabled={!canUndo}
        onClick={() => usePhotoStore.getState().undo(photoId)}
        icon={<Undo2Icon className="size-[18px]" />}
        className={TILE}
      />
      <BarTile
        label={t('Redo')}
        shortcut={keyOf(PHOTO_KEYS.redo.id)}
        disabled={!canRedo}
        onClick={() => usePhotoStore.getState().redo(photoId)}
        icon={<Redo2Icon className="size-[18px]" />}
        className={TILE}
      />
      {placeFilled('dock-end') ? <BarSeparator /> : null}
      <Place name="dock-end" photoId={photoId} />
    </GlassBar>
  );
}
