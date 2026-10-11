'use client';

import { useIsPhone, useT } from '@photo/editor';
import { ensureFont, fontFamilyOf } from '@photo/engine';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@photo/ui/components/tabs';
import { useEffect } from 'react';

import {
  ADD_DRAG_TYPE,
  ADD_TABS,
  type AddItem,
} from '../../../features/add-items';
import { useBeginner } from '../../../shared/model/beginner';
import { FloatingSheet } from '../../../shared/ui/floating-sheet';
import { PhoneSheet } from '../../../shared/ui/phone-sheet';

function Tile({ item, photoId }: { item: AddItem; photoId: string }) {
  const t = useT();
  const close = () => useBeginner.getState().setSheet(null);
  const Icon = item.icon;
  const name = t(item.name);
  return (
    <button
      type="button"
      draggable={item.draggable}
      onDragStart={(event) => {
        event.dataTransfer.setData(ADD_DRAG_TYPE, item.id);
        event.dataTransfer.effectAllowed = 'copy';
      }}
      onDragEnd={(event) => {
        if (event.dataTransfer.dropEffect !== 'none') close();
      }}
      onClick={() => {
        close();
        item.add(photoId);
      }}
      className="flex h-[92px] flex-col items-center justify-center gap-2 rounded-xl bg-accent/50 px-2 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {item.font ? (
        <span
          aria-hidden="true"
          className="leading-none whitespace-nowrap text-foreground"
          style={{
            fontFamily: fontFamilyOf(item.font.font),
            fontWeight: Number(item.font.weight) || 400,
            fontSize: item.font.size,
            letterSpacing: `${item.font.letterSpacing / 100}em`,
            textTransform: item.font.uppercase ? 'uppercase' : undefined,
          }}
        >
          {item.font.text}
        </span>
      ) : Icon ? (
        <Icon className="size-6 text-foreground" />
      ) : null}
      <span className="text-xs whitespace-nowrap">{name}</span>
    </button>
  );
}

/**
 * Add: text, shapes, ready-made layers and pictures, four by two in tabs.
 * A click puts one on the photo, on a layer of its own; text, shapes and
 * ready-made layers can be dragged onto the photo instead. On a phone, a
 * sheet from the bottom, a tap to add.
 */
export function AddSheet({ photoId }: { photoId: string }) {
  const t = useT();
  const open = useBeginner((s) => s.sheet === 'add');
  const phone = useIsPhone();
  // The texts' fonts load when the sheet opens, so each tile shows its face.
  useEffect(() => {
    if (!open) return;
    for (const item of ADD_TABS[0].items) {
      if (item.font) {
        void ensureFont(item.font.font, item.font.weight, item.font.text);
      }
    }
  }, [open]);

  const close = () => useBeginner.getState().setSheet(null);
  const tabs = (
    <Tabs defaultValue={ADD_TABS[0].id}>
      <TabsList>
        {ADD_TABS.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id}>
            {t(tab.name)}
          </TabsTrigger>
        ))}
      </TabsList>
      {ADD_TABS.map((tab) => (
        <TabsContent key={tab.id} value={tab.id}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] gap-2 max-sm:grid-cols-[repeat(auto-fill,minmax(6rem,1fr))]">
            {tab.items.map((item) => (
              <Tile key={item.id} item={item} photoId={photoId} />
            ))}
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );
  if (phone) {
    return (
      <PhoneSheet
        title={t('Add')}
        open={open}
        onOpenChange={(next) => !next && close()}
      >
        {tabs}
      </PhoneSheet>
    );
  }
  return (
    <FloatingSheet
      title={t('Add')}
      open={open}
      onClose={close}
      // A tablet held upright: just over the dock, in reach (design 402-T).
      className="top-1/2 w-[640px] -translate-y-1/2 pointer-coarse:portrait:top-auto pointer-coarse:portrait:bottom-[92px] pointer-coarse:portrait:translate-y-0"
    >
      {tabs}
      <p className="text-center text-xs text-muted-foreground">
        {t('Click to add · drag onto the photo')}
      </p>
    </FloatingSheet>
  );
}
