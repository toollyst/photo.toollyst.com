'use client';

import { cn, useHeldTool, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import type { ComponentType, ReactNode } from 'react';

import { pressTool } from '../../../shared/lib/photo-layers';

const TILE =
  'h-8 min-w-0 justify-start gap-1.5 rounded-lg px-2 text-(length:--text-ui) aria-pressed:border-brand/40 aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:h-11';

/** A button of the blur's part of the column: a tool taken and put down, or what is on and off. */
export function PartButton({
  icon: Icon,
  children,
  className,
  ...props
}: {
  icon: ComponentType<{ className?: string }>;
  children: ReactNode;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
}) {
  const { pressed, ...rest } = props;
  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={pressed}
      className={cn(TILE, className)}
      {...rest}
    >
      <Icon className="size-3.5" />
      {children}
    </Button>
  );
}

/** A tool of the blur's, by its button: pressed again it is put down. */
export function ToolButton({
  photoId,
  tool,
  name,
  icon,
  className,
}: {
  photoId: string;
  tool: string;
  name: string;
  icon: ComponentType<{ className?: string }>;
  className?: string;
}) {
  const t = useT();
  const held = useHeldTool(photoId);
  return (
    <PartButton
      icon={icon}
      pressed={held === tool}
      onClick={() => pressTool(photoId, tool)}
      className={className}
    >
      {t(name)}
    </PartButton>
  );
}
