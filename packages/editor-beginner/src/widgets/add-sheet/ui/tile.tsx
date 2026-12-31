'use client';

import { cn, useT } from '@photo/editor';
import { fontFamilyOf } from '@photo/engine';
import { IconButton } from '@photo/ui-fields';
import { XIcon } from 'lucide-react';
import { useState } from 'react';

import { ADD_DRAG_TYPE, type AddItem } from '../../../features/add-items';
import type { TilePictures } from '../../../shared/lib/tile-picture';
import { removeShape } from '../../../shared/model/tools/own-shapes';
import { TilePicture } from '../../../shared/ui/tile-picture';
import { KeptLook, KeptMenu } from './kept';

/** A text's own words in its font, at a tile's size. */
function FontLook({ font }: { font: NonNullable<AddItem['font']> }) {
  return (
    <span
      aria-hidden="true"
      className="leading-none whitespace-nowrap text-foreground"
      style={{
        fontFamily: fontFamilyOf(font.font),
        fontWeight: Number(font.weight) || 400,
        fontSize: font.size,
        letterSpacing: `${font.letterSpacing / 100}em`,
        textTransform: font.uppercase ? 'uppercase' : undefined,
      }}
    >
      {font.text}
    </span>
  );
}

/**
 * One thing to add: what it looks like over its name, 92 px high whatever
 * it shows (taller only for a long name of the person's own), so a picture coming in moves nothing. When it can't be added
 * now it is dimmed and says why; it still takes the focus, to say so.
 */
export function Tile({
  item,
  pictures,
  reason,
  whole,
  option,
  onAdd,
  onDropped,
}: {
  item: AddItem;
  pictures: TilePictures;
  /** Why it can't be added now, said already. */
  reason: string | null;
  /** The others change only what is selected; this one, all of the photo. */
  whole?: boolean;
  /** In the search's results: picked by the arrow keys, not by Tab. */
  option?: { id: string; selected: boolean };
  onAdd: () => void;
  onDropped: () => void;
}) {
  const t = useT();
  const [dragged, setDragged] = useState(false);
  const Icon = item.icon;
  const icon = item.font ? (
    <FontLook font={item.font} />
  ) : Icon ? (
    <Icon
      className={cn('size-6 text-foreground', reason && 'size-5 opacity-50')}
    />
  ) : null;
  const { own, kept } = item;
  // A name someone gave is whole, however long.
  const given = own?.name ?? kept?.name;
  const tile = (
    <button
      type="button"
      {...(option && {
        role: 'option',
        id: option.id,
        'aria-selected': option.selected,
        tabIndex: -1,
      })}
      aria-disabled={reason ? true : undefined}
      // The sheet gets out of the way while one is (`add-sheet.tsx`).
      data-dragged={dragged || undefined}
      draggable={item.draggable && !reason}
      onDragStart={(event) => {
        event.dataTransfer.setData(ADD_DRAG_TYPE, item.id);
        event.dataTransfer.effectAllowed = 'copy';
        // Once the drag is under way: a source that can't be pressed any
        // more as it starts ends it in Chrome.
        setTimeout(() => setDragged(true));
      }}
      onDragEnd={(event) => {
        setDragged(false);
        if (event.dataTransfer.dropEffect !== 'none') onDropped();
      }}
      onClick={onAdd}
      className={cn(
        'relative flex min-w-0 flex-col items-center rounded-xl bg-accent/50 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
        given !== undefined ? 'min-h-[92px] w-full' : 'h-[92px]',
        reason ? 'cursor-default' : 'hover:bg-accent hover:text-foreground',
        option?.selected && 'bg-accent text-foreground ring-2 ring-ring',
      )}
    >
      {whole ? (
        <span
          data-whole
          className="absolute top-1 right-1 z-10 rounded-md bg-background/85 px-1 text-2xs whitespace-nowrap text-foreground"
        >
          {t('Whole photo')}
        </span>
      ) : null}
      {reason ? (
        <>
          <span className="flex h-9 shrink-0 items-center">{icon}</span>
          <span className="text-xs leading-5 whitespace-nowrap">
            {t(item.name)}
          </span>
          <span className="flex h-8 items-center px-1.5 text-center text-xs leading-4 text-balance [overflow-wrap:anywhere]">
            {reason}
          </span>
        </>
      ) : (
        <>
          {kept ? (
            <KeptLook entry={kept} />
          ) : item.preview ? (
            <TilePicture
              id={item.id}
              pictures={pictures}
              icon={icon}
              className="h-16 w-full shrink-0 rounded-t-xl"
            />
          ) : (
            <span className="flex h-16 w-full shrink-0 items-center justify-center overflow-hidden px-2">
              {icon}
            </span>
          )}
          {given !== undefined ? (
            <span className="px-1.5 py-1.5 text-center text-xs leading-4 [overflow-wrap:anywhere]">
              {given}
            </span>
          ) : (
            <span className="text-xs leading-7 whitespace-nowrap">
              {t(item.name)}
            </span>
          )}
        </>
      )}
    </button>
  );
  if (kept && !option) return <KeptMenu entry={kept}>{tile}</KeptMenu>;
  if (!own || option) return tile;
  return (
    <div className="group relative min-w-0">
      {tile}
      <IconButton
        label={t('Remove {name}', { name: own.name })}
        icon={<XIcon className="size-3.5" />}
        onClick={() => void removeShape(own)}
        className="absolute top-1 right-1 size-6 rounded-md opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:size-9 pointer-coarse:opacity-100"
      />
    </div>
  );
}
