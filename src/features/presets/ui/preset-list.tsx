'use client';

import type { PresetDefinition } from '@photo/engine';
import { getTool, presets } from '@photo/tools';
import {
  BookmarkIcon,
  CopyPlusIcon,
  EllipsisIcon,
  PencilIcon,
  Trash2Icon,
} from 'lucide-react';
import { useEffect } from 'react';

import { Button } from '@/src/shared/ui/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/src/shared/ui/shadcn/dropdown-menu';

import { applyPreset, applyPresetToAll } from '../lib/apply';
import { type UserPreset, usePresetStore } from '../model/store';

type Row = {
  id: string;
  name: string;
  description: string;
  icon: PresetDefinition['icon'];
  steps: PresetDefinition['steps'];
  user?: UserPreset;
};

const stepNames = (steps: Row['steps']) =>
  steps
    .map((step) => getTool(step.toolId)?.name ?? 'Unavailable tool')
    .join(' → ');

function PresetRow({ row, onApplied }: { row: Row; onApplied?: () => void }) {
  const { openRename, remove } = usePresetStore.getState();
  return (
    <li className="group/preset flex items-center gap-1 rounded-xl transition-colors hover:bg-muted">
      <button
        type="button"
        title={`${row.description}\n${stepNames(row.steps)}`}
        onClick={() => {
          if (applyPreset(row)) onApplied?.();
        }}
        className="flex min-h-8 min-w-0 flex-1 items-center gap-2.5 rounded-xl py-1 pl-2.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <row.icon className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {row.name}
        </span>
        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
          {row.steps.length} steps
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`More actions for ${row.name}`}
              className="mr-1 shrink-0 text-muted-foreground"
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={() => applyPresetToAll(row)}>
            <CopyPlusIcon />
            Apply to all open photos
          </DropdownMenuItem>
          {row.user ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  if (row.user) openRename(row.user);
                }}
              >
                <PencilIcon />
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => remove(row.id)}
              >
                <Trash2Icon />
                Delete preset
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** Built-in and saved presets. Click applies to the open photo. */
export function PresetList({ onApplied }: { onApplied?: () => void }) {
  const userPresets = usePresetStore((s) => s.userPresets);
  useEffect(() => usePresetStore.getState().load(), []);

  const rows: Row[] = [
    ...userPresets.map((preset) => ({
      id: preset.id,
      name: preset.name,
      description: 'Saved from your steps.',
      icon: BookmarkIcon,
      steps: preset.steps,
      user: preset,
    })),
    ...presets,
  ];

  return (
    <section aria-label="Presets">
      <h3 className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        Presets
      </h3>
      <ul className="grid grid-cols-1 gap-0.5">
        {rows.map((row) => (
          <PresetRow key={row.id} row={row} onApplied={onApplied} />
        ))}
      </ul>
    </section>
  );
}
