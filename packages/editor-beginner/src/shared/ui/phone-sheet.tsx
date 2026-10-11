'use client';

import { cn, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from '@photo/ui/components/drawer';
import type { ReactNode } from 'react';

/**
 * A sheet rising from the bottom of a phone, in place of what floats beside
 * the photo on a larger screen (a popover, a menu, a drawer): its name and
 * Done on top, a swipe down closes it too.
 */
export function PhoneSheet({
  title,
  open,
  onOpenChange,
  className,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => onOpenChange(next)}
      showSwipeHandle
    >
      <DrawerContent className={cn('font-studio', className)}>
        <DrawerHeader className="flex-row items-center gap-2 pb-2 text-left">
          <DrawerTitle className="flex-1 text-left whitespace-nowrap">
            {title}
          </DrawerTitle>
          <DrawerClose
            render={
              <Button variant="ghost" size="sm" className="-mr-2 h-9 px-3" />
            }
          >
            {t('Done')}
          </DrawerClose>
        </DrawerHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(16px,env(safe-area-inset-bottom))] scrollbar-none">
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
