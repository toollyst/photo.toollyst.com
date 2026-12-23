'use client';

import { cn, useT } from '@photo/editor';
import { fontFamilyOf } from '@photo/engine';
import { Spinner } from '@photo/ui/components/spinner';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import {
  ADD_DRAG_TYPE,
  type AddItem,
  type TilePictures,
} from '../../../features/add-items';

/** Device pixels a picture is drawn at, at most: past 2 none can tell. */
const MOST_RATIO = 2;

/**
 * What a layer does, on the middle of the photo at the tile's own pixels
 * (never scaled down again, so a fine effect stays seen). Its icon until
 * it is drawn, and when it can't be.
 */
function TilePicture({
  id,
  pictures,
  icon,
}: {
  id: string;
  pictures: TilePictures;
  icon: React.ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const url = useSyncExternalStore(
    pictures.subscribe,
    () => pictures.url(id),
    () => null,
  );
  // Drawn only while the tile is in view.
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return pictures.unsee(id);
        // Its size laid out, whatever the sheet's opening scales it to.
        const { width, height } = getComputedStyle(box);
        const ratio = Math.min(MOST_RATIO, window.devicePixelRatio);
        pictures.see(id, {
          width: Math.floor(Number.parseFloat(width) * ratio),
          height: Math.floor(Number.parseFloat(height) * ratio),
        });
      },
      { root: box.closest('[data-tiles]') },
    );
    observer.observe(box);
    return () => {
      observer.disconnect();
      pictures.unsee(id);
    };
  }, [id, pictures]);
  return (
    <span
      ref={ref}
      className="flex h-16 w-full shrink-0 items-center justify-center overflow-hidden rounded-t-xl"
    >
      {url ? (
        // biome-ignore lint/performance/noImgElement: a picture made here, by its blob
        <img
          src={url}
          alt=""
          decoding="sync"
          draggable={false}
          className="size-full object-cover"
        />
      ) : (
        icon
      )}
    </span>
  );
}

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
 * it shows, so a picture coming in moves nothing. When it can't be added
 * now it is dimmed and says why; it still takes the focus, to say so.
 */
export function Tile({
  item,
  pictures,
  reason,
  busy,
  option,
  onAdd,
  onDropped,
}: {
  item: AddItem;
  pictures: TilePictures;
  /** Why it can't be added now, said already. */
  reason: string | null;
  /** Being made now (a RAW developing). */
  busy: boolean;
  /** In the search's results: picked by the arrow keys, not by Tab. */
  option?: { id: string; selected: boolean };
  onAdd: () => void;
  onDropped: () => void;
}) {
  const t = useT();
  const [dragged, setDragged] = useState(false);
  const Icon = item.icon;
  const icon = busy ? (
    <Spinner aria-hidden className="size-6 motion-reduce:animate-none" />
  ) : item.font ? (
    <FontLook font={item.font} />
  ) : Icon ? (
    <Icon
      className={cn('size-6 text-foreground', reason && 'size-5 opacity-50')}
    />
  ) : null;
  return (
    <button
      type="button"
      {...(option && {
        role: 'option',
        id: option.id,
        'aria-selected': option.selected,
        tabIndex: -1,
      })}
      aria-disabled={reason ? true : undefined}
      aria-busy={busy || undefined}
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
        'flex h-[92px] min-w-0 flex-col items-center rounded-xl bg-accent/50 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
        reason ? 'cursor-default' : 'hover:bg-accent hover:text-foreground',
        option?.selected && 'bg-accent text-foreground ring-2 ring-ring',
      )}
    >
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
          {item.preview ? (
            <TilePicture id={item.id} pictures={pictures} icon={icon} />
          ) : (
            <span className="flex h-16 w-full shrink-0 items-center justify-center overflow-hidden px-2">
              {icon}
            </span>
          )}
          <span className="text-xs leading-7 whitespace-nowrap">
            {t(item.name)}
          </span>
        </>
      )}
    </button>
  );
}
