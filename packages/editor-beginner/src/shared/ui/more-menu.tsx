'use client';

import {
  type Alignment,
  alignSteps,
  type LayerMark,
  listedAs,
  markLayers,
  markOf,
  placedBox,
  type Step,
} from '@photo/doc';
import {
  cn,
  formatKey,
  layerFrame,
  msg,
  PhoneSheet,
  type Photo,
  pictureAspect,
  useIsPhone,
  useKeyLabels,
  usePhotoStore,
  usePicked,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from '@photo/ui/components/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  CheckIcon,
  CopyCheckIcon,
  EllipsisIcon,
  LockKeyholeIcon,
} from 'lucide-react';
import { Fragment, type ReactNode, useState } from 'react';

import { useManyPicked } from '../lib/use/use-many';
import {
  type LayerCommand,
  layerCommands,
  SAME_WORDS,
  sameOf,
  selectedLayers,
  selectSame,
} from '../model/layer-actions';
import { BarTile } from './glass';
import { MarkPicker } from './stage/layer-marks';

const ALIGN: {
  how: Alignment;
  label: string;
  icon: typeof AlignStartVerticalIcon;
}[] = [
  { how: 'left', label: msg('Left'), icon: AlignStartVerticalIcon },
  { how: 'center', label: msg('Center'), icon: AlignCenterVerticalIcon },
  { how: 'right', label: msg('Right'), icon: AlignEndVerticalIcon },
  { how: 'top', label: msg('Top'), icon: AlignStartHorizontalIcon },
  { how: 'middle', label: msg('Middle'), icon: AlignCenterHorizontalIcon },
  { how: 'bottom', label: msg('Bottom'), icon: AlignEndHorizontalIcon },
];

const align = (photo: Photo, step: Step, how: Alignment) =>
  usePhotoStore.getState().edit(photo.id, (now) =>
    alignSteps(now, [step.id], how, {
      frame: layerFrame(photo),
      pictureAspect,
    }),
  );

/** A row of the phone's sheet: a whole line for a finger. */
export function SheetRow({
  icon,
  label,
  destructive,
  disabled,
  pressed,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  /** Something on or off. */
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'h-12 w-full justify-start gap-3 rounded-(--radius-sheet-row) px-3 text-sm font-normal whitespace-nowrap',
        destructive && 'text-destructive',
      )}
    >
      {icon}
      {label}
      {pressed ? <CheckIcon className="ml-auto" /> : null}
    </Button>
  );
}

/** What several layers, or the one selected, are asked about: their steps. */
const useSelectedLayers = (photo: Photo) => {
  const many = useManyPicked(photo.id);
  const picked = usePicked((s) => s.ids);
  return selectedLayers(photo, many ? picked : null);
};

/** Marks layers, or takes the mark off. */
const markWith = (photo: Photo, ids: string[], mark: LayerMark | null) =>
  usePhotoStore.getState().edit(photo.id, (now) => markLayers(now, ids, mark));

/** The marks the layers have now. */
const marksOf = (photo: Photo, ids: string[]) =>
  ids.flatMap((id) => markOf(photo, listedAs(photo, id)) ?? []);

/**
 * The ⋯ on a phone: the same actions in a sheet from the bottom, lining up
 * as a row of icons.
 */
function MoreSheet({ photo, step }: { photo: Photo; step: Step | null }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const movable = step && placedBox(step);
  return (
    <>
      <BarTile
        label={t('More')}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        icon={<EllipsisIcon className="size-4" />}
        className="pointer-coarse:size-11"
      />
      <PhoneSheet title={t('More')} open={open} onOpenChange={setOpen}>
        {movable ? (
          <section aria-label={t('Align on the photo')} className="mb-2">
            <h3 className="px-1 pb-2 text-xs font-medium whitespace-nowrap text-muted-foreground">
              {t('Align on the photo')}
            </h3>
            <div className="grid grid-cols-6 gap-1.5">
              {ALIGN.map(({ how, label, icon: Icon }) => (
                <Button
                  key={how}
                  variant="secondary"
                  aria-label={t(label)}
                  title={t(label)}
                  onClick={() => align(photo, step, how)}
                  className="h-11 rounded-lg px-0"
                >
                  <Icon />
                </Button>
              ))}
            </div>
          </section>
        ) : null}
        <LayerSheetRows photo={photo} onDone={() => setOpen(false)} />
      </PhoneSheet>
    </>
  );
}

/** Everything that can be done with what is selected, a line each, in a phone's sheet. */
export function LayerSheetRows({
  photo,
  onDone,
}: {
  photo: Photo;
  /** One was pressed: the sheet has done its work. */
  onDone?: () => void;
}) {
  const t = useT();
  const ids = useSelectedLayers(photo);
  const [one] = ids;
  const same = ids.length === 1 && one ? sameOf(photo, one) : [];
  if (!ids.length) return null;
  return (
    <>
      <MarkPicker
        value={marksOf(photo, ids)}
        onPick={(mark) => markWith(photo, ids, mark)}
        className="mb-2 justify-between"
      />
      {layerCommands(photo, ids)
        .flat()
        .map(({ id, label, icon: Icon, destructive, why, run }) => (
          <SheetRow
            key={id}
            icon={<Icon />}
            label={t(label)}
            destructive={destructive}
            disabled={!!why}
            onClick={() => {
              onDone?.();
              run();
            }}
          />
        ))}
      {one && same.length ? (
        <section aria-label={t('Select the same')}>
          <h3 className="px-3 pt-3 pb-1 text-xs font-medium whitespace-nowrap text-muted-foreground">
            {t('Select the same')}
          </h3>
          {same.map(({ by, count }) => (
            <SheetRow
              key={by}
              icon={<CopyCheckIcon />}
              label={`${t(SAME_WORDS[by])} · ${count}`}
              onClick={() => {
                onDone?.();
                selectSame(photo, one, by);
              }}
            />
          ))}
        </section>
      ) : null}
    </>
  );
}

/** The parts a menu is made of: a dropdown's and a right-click's are the same but in name. */
export type MenuParts = {
  Item: typeof DropdownMenuItem | typeof ContextMenuItem;
  Separator: typeof DropdownMenuSeparator | typeof ContextMenuSeparator;
  Shortcut: typeof DropdownMenuShortcut | typeof ContextMenuShortcut;
  Sub: typeof DropdownMenuSub | typeof ContextMenuSub;
  SubTrigger: typeof DropdownMenuSubTrigger | typeof ContextMenuSubTrigger;
  SubContent: typeof DropdownMenuSubContent | typeof ContextMenuSubContent;
};
const DROPDOWN: MenuParts = {
  Item: DropdownMenuItem,
  Separator: DropdownMenuSeparator,
  Shortcut: DropdownMenuShortcut,
  Sub: DropdownMenuSub,
  SubTrigger: DropdownMenuSubTrigger,
  SubContent: DropdownMenuSubContent,
};
export const RIGHT_CLICK: MenuParts = {
  Item: ContextMenuItem,
  Separator: ContextMenuSeparator,
  Shortcut: ContextMenuShortcut,
  Sub: ContextMenuSub,
  SubTrigger: ContextMenuSubTrigger,
  SubContent: ContextMenuSubContent,
};

/** A group's lines: a command, or those behind one line. */
function linesOf(group: LayerCommand[]): (LayerCommand | LayerCommand[])[] {
  const lines: (LayerCommand | LayerCommand[])[] = [];
  for (const each of group) {
    const last = lines.at(-1);
    if (each.behind && Array.isArray(last) && last[0].behind === each.behind) {
      last.push(each);
    } else lines.push(each.behind ? [each] : each);
  }
  return lines;
}

/** What can be done with layers `ids`, in a menu; `extras` before taking them away. */
export function LayerMenuItems({
  photo,
  ids,
  parts,
  extras,
}: {
  photo: Photo;
  ids: string[];
  parts: MenuParts;
  extras?: ReactNode;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const { Item, Separator, Shortcut, Sub, SubTrigger, SubContent } = parts;
  const groups = layerCommands(photo, ids).filter((group) => group.length);
  const [one] = ids;
  const same = ids.length === 1 && one ? sameOf(photo, one) : [];
  const item = ({
    id,
    label,
    icon: Icon,
    key,
    shown,
    destructive,
    why,
    run,
  }: LayerCommand) => {
    const said = key ? keyOf(key) : shown && formatKey(shown);
    return (
      <Item
        key={id}
        data-command={id}
        variant={destructive ? 'destructive' : 'default'}
        disabled={!!why}
        onClick={run}
      >
        <Icon />
        {t(label)}
        {said ? <Shortcut>{said}</Shortcut> : null}
      </Item>
    );
  };
  return groups.map((group, index) => (
    <Fragment key={group[0].id}>
      {index ? <Separator /> : null}
      {index === groups.length - 1 ? (
        <>
          {one && same.length ? (
            <Sub>
              <SubTrigger className="gap-2">
                <CopyCheckIcon />
                {t('Select the same')}
              </SubTrigger>
              <SubContent className="w-max whitespace-nowrap">
                {same.map(({ by, count }) => (
                  <Item key={by} onClick={() => selectSame(photo, one, by)}>
                    {t(SAME_WORDS[by])}
                    <Shortcut>{count}</Shortcut>
                  </Item>
                ))}
              </SubContent>
            </Sub>
          ) : null}
          {extras}
          <MarkPicker
            value={marksOf(photo, ids)}
            onPick={(mark) => markWith(photo, ids, mark)}
            className="px-1 py-1"
          />
          <Separator />
        </>
      ) : null}
      {linesOf(group).map((line) =>
        Array.isArray(line) ? (
          <Sub key={line[0].id}>
            <SubTrigger data-command={line[0].behind} className="gap-2">
              <LockKeyholeIcon />
              {t(line[0].behind ?? '')}
            </SubTrigger>
            <SubContent className="w-max whitespace-nowrap">
              {line.map(item)}
            </SubContent>
          </Sub>
        ) : (
          item(line)
        ),
      )}
    </Fragment>
  ));
}

/**
 * The ⋯ beside what is selected: line it up on the photo, then all that a
 * right-click on its row offers. On a phone, in a sheet.
 */
export function MoreMenu({ photo, step }: { photo: Photo; step: Step | null }) {
  const t = useT();
  const phone = useIsPhone();
  const ids = useSelectedLayers(photo);
  if (phone) return <MoreSheet photo={photo} step={step} />;
  const movable = step && placedBox(step);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarTile
            label={t('More')}
            icon={<EllipsisIcon className="size-4" />}
            className="pointer-coarse:size-11"
          />
        }
      />
      <DropdownMenuContent align="end" className="w-max whitespace-nowrap">
        {movable ? (
          <>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <AlignCenterVerticalIcon />
                {t('Align on the photo')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {ALIGN.map(({ how, label, icon: Icon }) => (
                  <DropdownMenuItem
                    key={how}
                    onClick={() => align(photo, step, how)}
                  >
                    <Icon />
                    {t(label)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <LayerMenuItems photo={photo} ids={ids} parts={DROPDOWN} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
