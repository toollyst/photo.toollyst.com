'use client';

import type { PresetDefinition } from '@photo/engine';
import { getTool, presets } from '@photo/tools';
import { BookmarkIcon } from 'lucide-react';
import { useEffect } from 'react';

import { applyPreset } from '../lib/apply';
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
  return (
    <li className="flex items-center rounded-xl transition-colors hover:bg-muted">
      <button
        type="button"
        title={`${row.description}\n${stepNames(row.steps)}`}
        onClick={() => {
          if (applyPreset(row)) onApplied?.();
        }}
        className="flex min-h-8 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-1 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <row.icon className="size-4 shrink-0" />
        {/* The steps are listed in the tooltip, so the name keeps the room. */}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {row.name}
          <span className="sr-only">, {row.steps.length} steps</span>
        </span>
      </button>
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
      <ul className="grid grid-cols-1 gap-0.5">
        {rows.map((row) => (
          <PresetRow key={row.id} row={row} onApplied={onApplied} />
        ))}
      </ul>
    </section>
  );
}
