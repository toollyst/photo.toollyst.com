'use client';

import { PhotoDropzone, usePhotoStore } from '@photo/editor';
import { useEffect } from 'react';

/**
 * The tool page's drop target. While the page is shown, every photo opened
 * (drop, paste, Home's picker) starts with this tool as a layer, its
 * settings beside it in the editor.
 */
export function ToolDropzone({ toolId }: { toolId: string }) {
  useEffect(() => {
    const { setPendingTool } = usePhotoStore.getState();
    setPendingTool(toolId);
    return () => setPendingTool(null);
  }, [toolId]);

  return <PhotoDropzone />;
}
