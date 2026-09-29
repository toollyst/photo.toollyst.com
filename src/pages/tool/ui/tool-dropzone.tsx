'use client';

import { useEffect } from 'react';

import { usePhotoStore } from '@/src/entities/photo';
import { PhotoDropzone } from '@/src/features/open-photo';
import { useLayoutStore } from '@/src/features/workspace-layout';
import { COMPACT_QUERY, matchesQuery } from '@/src/shared/lib/use-media-query';

/**
 * The tool page's drop target. While the page is shown, every photo opened
 * (drop, paste or picker) starts with this tool as a step, and phones jump to
 * its settings.
 */
export function ToolDropzone({ toolId }: { toolId: string }) {
  useEffect(() => {
    const { setPendingTool } = usePhotoStore.getState();
    setPendingTool(toolId, {
      onApplied: () => {
        if (matchesQuery(COMPACT_QUERY)) {
          useLayoutStore.getState().setMobileView('settings');
        }
      },
    });
    return () => setPendingTool(null);
  }, [toolId]);

  return <PhotoDropzone />;
}
