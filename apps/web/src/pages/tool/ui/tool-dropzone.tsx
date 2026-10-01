'use client';

import { getTool } from '@photo/engine-tools';
import { useEffect } from 'react';

import { usePhotoStore } from '@/src/entities/photo';
import { useAppViewStore } from '@/src/features/app-view';
import { PhotoDropzone } from '@/src/features/open-photo';
import { toolRecipe } from '@/src/features/presets';
import { useLayoutStore } from '@/src/features/workspace-layout';
import { COMPACT_QUERY, matchesQuery } from '@/src/shared/lib/use-media-query';

/**
 * The tool page's drop target. While the page is shown, every photo opened
 * (drop, paste or picker) starts with this tool. In Quick it goes in as a
 * one-step recipe showing all its settings; in Pro as a step, and phones jump
 * to its settings.
 */
export function ToolDropzone({ toolId }: { toolId: string }) {
  const view = useAppViewStore((s) => s.view);

  useEffect(() => {
    const { setPendingTool } = usePhotoStore.getState();
    const tool = getTool(toolId);
    if (view === 'quick' && tool) {
      const recipe = toolRecipe(tool);
      setPendingTool(toolId, {
        knobs: recipe.steps[0].knobs,
        group: { name: recipe.name, presetId: recipe.id, quick: true },
      });
    } else {
      setPendingTool(toolId, {
        onApplied: () => {
          if (matchesQuery(COMPACT_QUERY)) {
            useLayoutStore.getState().setMobileView('settings');
          }
        },
      });
    }
    return () => setPendingTool(null);
  }, [toolId, view]);

  return <PhotoDropzone />;
}
