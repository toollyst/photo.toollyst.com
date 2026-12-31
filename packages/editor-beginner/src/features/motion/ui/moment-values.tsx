'use client';

import { cn, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { NumberInput } from '@photo/ui-fields';
import { SlidersHorizontalIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { useAsked } from '../lib/use-asked';

export type MomentValue = {
  name: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
};

/** How what is selected is at the moment shown, in numbers: what the handles on the photo do, for the keys. */
export function MomentValues({
  values,
  children,
}: {
  /** None: nothing it could be of is selected. */
  values: readonly MomentValue[];
  children?: ReactNode;
}) {
  const t = useT();
  const [isOpen, setIsOpen] = useAsked('values');
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            disabled={!values.length}
            className="shrink-0 gap-1.5 text-xs pointer-coarse:h-11"
          />
        }
      >
        <SlidersHorizontalIcon aria-hidden />
        {t('At this moment')}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        aria-label={t('At this moment')}
        className={cn('grid w-56 gap-2 p-3 text-xs')}
      >
        {values.map(({ name, value, ...rest }) => (
          <div
            key={name}
            className="flex items-center justify-between gap-3 whitespace-nowrap text-muted-foreground"
          >
            {name}
            <NumberInput
              label={name}
              value={Math.round(value * 100) / 100}
              {...rest}
              className="w-24"
            />
          </div>
        ))}
        {children}
      </PopoverContent>
    </Popover>
  );
}
