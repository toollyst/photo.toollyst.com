'use client';

import { toolOf, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import { pressTool } from '../lib/photo-layers';

/** Takes a tool in hand from the values it changes on the photo. */
export function ToolButton({ photoId, id }: { photoId: string; id: string }) {
  const t = useT();
  const tool = toolOf(id);
  if (!tool) return null;
  return (
    <Button
      variant="outline"
      data-take-tool={id}
      onClick={() => pressTool(photoId, id)}
      className="h-9 w-full justify-start gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
    >
      <tool.icon className="size-4 text-muted-foreground" />
      {t(tool.name)}
    </Button>
  );
}
