'use client';

import type { SettingGroup } from '@photo/engine-tools';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@photo/ui/components/collapsible';
import { ChevronDownIcon } from 'lucide-react';
import { type ReactNode, useRef } from 'react';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { FORM_GRID } from './prop-control';
import { RESET_ROOM, ResetButton } from './reset-button';

/**
 * Settings in their two columns, as wide as the room beside the resets;
 * `inset`: where what holds them keeps that room already.
 */
export function SettingRows({
  inset = false,
  children,
}: {
  inset?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn('@container', !inset && RESET_ROOM)}>
      <div className={FORM_GRID}>{children}</div>
    </div>
  );
}

/**
 * A named group of settings: its name folds and opens it, with how many
 * in it differ while it is folded, and beside it a reset of them all.
 * `aside`: a pick of its own on the name's line, there folded too. `own`:
 * its settings lay out their rows themselves.
 */
export function SettingGroupSection({
  group,
  open,
  changed,
  onOpenChange,
  onReset,
  aside,
  own = false,
  children,
}: {
  group: Pick<SettingGroup, 'id'> & { label: string };
  open: boolean;
  /** How many of its settings differ from the defaults. */
  changed: number;
  onOpenChange: (open: boolean) => void;
  onReset: () => void;
  aside?: ReactNode;
  own?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const trigger = useRef<HTMLButtonElement>(null);
  const name = t(group.label, undefined, 'group');
  return (
    <section aria-label={name} className="border-t first:border-t-0">
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <div className={RESET_ROOM}>
          <div className="@container relative grid grid-rows-[auto]">
            <h3>
              <CollapsibleTrigger
                ref={trigger}
                className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-lg text-left text-xs font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/30 pointer-coarse:h-11"
              >
                {name}
                {changed && !open ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="grid h-4 min-w-4 place-items-center rounded-full bg-brand/10 px-1 text-2xs text-brand tabular-nums"
                    >
                      {changed}
                    </span>
                    <span className="sr-only">
                      {t('{count} changed', { count: changed })}
                    </span>
                  </>
                ) : null}
                <ChevronDownIcon
                  className={cn(
                    'ml-auto size-4 text-muted-foreground transition-transform motion-reduce:transition-none',
                    open && 'rotate-180',
                  )}
                />
              </CollapsibleTrigger>
            </h3>
            {aside ? (
              // Over the name's button, which it can't be in, clear of its arrow.
              <div className="pointer-events-none absolute inset-y-0 right-6 flex items-center *:pointer-events-auto">
                {aside}
              </div>
            ) : null}
            {changed ? (
              <ResetButton
                label={t('Reset {name} settings', { name: name.toLowerCase() })}
                onClick={() => {
                  trigger.current?.focus();
                  onReset();
                }}
              />
            ) : null}
          </div>
        </div>
        <CollapsibleContent className="pt-1 pb-3">
          {own ? children : <SettingRows>{children}</SettingRows>}
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
