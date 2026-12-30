'use client';

import { cn } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { type ReactNode, useId } from 'react';

/** Something that is on or off, in one line: its name, the key that does it, and its switch. */
export function SwitchLine({
  name,
  hint,
  checked,
  onChange,
  className,
}: {
  name: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      className={cn(
        'flex min-h-8 items-center gap-2 pointer-coarse:min-h-11',
        className,
      )}
    >
      <label
        htmlFor={id}
        className="flex-1 text-(length:--text-ui) whitespace-nowrap"
      >
        {name}
      </label>
      {hint}
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
