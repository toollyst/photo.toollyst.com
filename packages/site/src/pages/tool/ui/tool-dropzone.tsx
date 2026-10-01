'use client';

import {
  COMPACT_QUERY,
  matchesQuery,
  PhotoDropzone,
  toolRecipe,
  useAppViewStore,
  useLayoutStore,
  usePhotoStore,
} from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import { useEffect } from 'react';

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
