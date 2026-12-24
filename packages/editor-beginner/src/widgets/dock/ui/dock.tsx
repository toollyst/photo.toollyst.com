'use client';

import {
  cn,
  isTypingTarget,
  type KeyCommand,
  keyCommand,
  msg,
  PHOTO_KEYS,
  Place,
  placeFilled,
  putDown,
  redoHere,
  SELECT,
  type ToolGroup,
  toolCommand,
  toolOf,
  toolOfCommand,
  tools,
  undoHere,
  useHeldTool,
  useKeyLabels,
  usePhotoStore,
  usePieces,
  useT,
  useTools,
  useUndonePieces,
} from '@photo/editor';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import {
  PlusIcon,
  Redo2Icon,
  SlidersHorizontalIcon,
  Undo2Icon,
} from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { AdjustPop } from '../../../features/adjust-pop';
import { CropPop } from '../../../features/crop-pop';
import {
  pressTool,
  showPhotoValues,
  toggleAdjust,
} from '../../../shared/lib/photo-layers';
import { useBeginner } from '../../../shared/model/beginner';
import { BarSeparator, BarTile, GlassBar } from '../../../shared/ui/glass';

type Tile = { id: string; label: string; icon: typeof PlusIcon };

/** What the dock has besides the tools: the Add sheet and the photo's light and color. */
const OWN = {
  add: { id: 'add', label: msg('Add'), icon: PlusIcon },
  adjust: { id: 'adjust', label: msg('Adjust'), icon: SlidersHorizontalIcon },
} satisfies Record<string, Tile>;

/** The dock's tiles, in groups apart: pointing (select, the hand), then making. */
const GROUPS = [
  ['select', 'hand'],
  ['add', 'text', 'adjust', 'crop'],
] as const;

/** The groups that have a tile beside the photo's column: the rest are there. */
const MAKING: ToolGroup[] = ['draw', 'type', 'measure'];

/**
 * The same beside the column: every tool that points, a tile for each group
 * that makes something (the tool it last had in hand), then Add.
 */
function groupsBeside(last: Partial<Record<ToolGroup, string>>): string[][] {
  const all = tools();
  return [
    all.filter(({ group }) => group === 'select').map(({ id }) => id),
    MAKING.flatMap((group) => {
      const own = all.filter((tool) => tool.group === group);
      return (own.find(({ id }) => id === last[group]) ?? own[0])?.id ?? [];
    }),
    ['add'],
  ].filter((group) => group.length);
}

const tileOf = (id: string): Tile | null => {
  if (id === 'add' || id === 'adjust') return OWN[id];
  const tool = toolOf(id);
  return tool ? { id, label: tool.name, icon: tool.icon } : null;
};

/** Its own rows of the keymap, beside the tools'; Adjust waits for a key. */
export const DOCK_KEYS: KeyCommand[] = [
  { id: toolCommand('add'), what: OWN.add.label, keys: ['='] },
  { id: toolCommand('adjust'), what: OWN.adjust.label, keys: [] },
];

function toggleAdd(photoId: string) {
  const open = useBeginner.getState().sheet !== 'add';
  // What is going on is finished first: something else comes next.
  putDown(photoId);
  useBeginner.setState({
    sheet: open ? 'add' : null,
    adjusting: false,
    cutting: false,
  });
}

function run(photoId: string, id: string, beside: boolean) {
  if (id === 'add') toggleAdd(photoId);
  else if (id !== 'adjust') pressTool(photoId, id);
  else if (beside) showPhotoValues(photoId);
  else toggleAdjust(photoId);
}

/** Whether a finger has another way (two fingers move the view). */
const mouseOnly = (id: string) => {
  const tool = toolOf(id);
  return tool?.kind === 'held' && !!tool.mouseOnly;
};

/** What a key asks the dock for, if anything. */
function askedFor(event: KeyboardEvent): string | null {
  const command = keyCommand(event);
  const own = DOCK_KEYS.find((each) => each.id === command);
  if (own) return own.id === toolCommand('add') ? 'add' : 'adjust';
  return toolOfCommand(command)?.id ?? null;
}

/** What opens over the dock from a tile. */
const POPS = { adjust: AdjustPop, crop: CropPop };

/** A tool's tile: taller for a finger, and on a phone a share of the width. */
const TILE =
  'size-[38px] min-w-7 shrink pointer-coarse:h-11 pointer-coarse:w-11 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1';

/** The glass a popover over the dock is made of, rising from its icon. */
const POP_GLASS =
  'w-auto max-w-[calc(100vw-32px)] gap-0 overflow-visible rounded-3xl bg-glass px-4 pt-3.5 pb-3 text-foreground shadow-2xl ring-1 ring-border backdrop-blur-[40px] backdrop-saturate-[1.8] data-open:duration-300 data-open:ease-[cubic-bezier(0.2,0.9,0.25,1.12)] data-[side=top]:slide-in-from-bottom-2 motion-reduce:animate-none';

/**
 * The popover's point, down to the icon it rises from: in the middle, or
 * over the icon when the popover moved over to stay on a narrow screen.
 */
function PopArrow({ pop }: { pop: keyof typeof POPS }) {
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
 * finger; on a phone the tiles share the screen's width. `beside` the
 * column: small, without what the column has (Adjust, Crop).
 */
export function Dock({
  photoId,
  beside = false,
  className,
}: {
  photoId: string;
  beside?: boolean;
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const sheet = useBeginner((s) => s.sheet);
  const adjusting = useBeginner((s) => s.adjusting);
  const cutting = useBeginner((s) => s.cutting);
  const held = useHeldTool(photoId);
  const lent = useTools((s) => s.lent);
  const last = useTools((s) => s.last);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const waiting = usePieces(photoId).length > 0;
  const undone = useUndonePieces(photoId);
  const canUndo = usePhotoStore((s) => !!s.undoStack[photoId]?.length);
  const canRedo = usePhotoStore((s) => !!s.redoStack[photoId]?.length);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      const id = askedFor(event);
      if (!id) return;
      event.preventDefault();
      // A held H would pick the hand up and put it down again and again.
      if (toolOf(id)?.kind === 'held' && event.repeat) return;
      run(photoId, id, beside);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoId, beside]);

  const pressed = (id: string) =>
    id === 'add'
      ? sheet === 'add'
      : id === 'adjust'
        ? adjusting
        : id === SELECT
          ? !sheet && !adjusting && !cutting && !lent && held === SELECT
          : (lent ?? held) === id;

  return (
    <GlassBar
      label={t('Tools')}
      data-dock
      className={cn(
        'h-[54px] gap-1 rounded-2xl px-2',
        // Beside the column the smallest windows leave less than it takes.
        beside && 'max-w-[calc(100%-1rem)]',
        className,
      )}
    >
      {(beside ? groupsBeside(last) : GROUPS).map((group, index) => (
        <Fragment key={group[0]}>
          {index > 0 ? <BarSeparator /> : null}
          {group.map((id) => {
            const own = tileOf(id);
            if (!own) return null;
            const { label, icon: Icon } = own;
            const tile = {
              label: t(label),
              shortcut: keyOf(toolCommand(id)),
              pressed: pressed(id),
              icon: <Icon className="size-[18px]" />,
              className: cn(
                TILE,
                'aria-pressed:bg-brand/20 aria-pressed:text-foreground',
                mouseOnly(id) && 'pointer-coarse:hidden',
              ),
            };
            if (id !== 'adjust' && id !== 'crop') {
              return (
                <BarTile
                  key={id}
                  {...tile}
                  onClick={() => run(photoId, id, beside)}
                />
              );
            }
            const Pop = POPS[id];
            return (
              <Popover
                key={id}
                open={pressed(id)}
                onOpenChange={(open, { reason }) => {
                  // It stays while the photo is worked on: its icon, Escape
                  // (the editor's, `useEscape`) or another tool closes it.
                  if (reason === 'outside-press' || reason === 'escape-key') {
                    return;
                  }
                  if (open !== pressed(id)) run(photoId, id, beside);
                }}
              >
                <PopoverTrigger
                  render={<BarTile {...tile} data-dock-pop={id} />}
                />
                <PopoverContent
                  side="top"
                  sideOffset={16}
                  aria-label={t(label)}
                  data-tool-pop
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
        disabled={!canUndo && !waiting}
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
