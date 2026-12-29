'use client';

import { toolOf, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import { pressTool } from '../lib/photo-layers';

const POINTS = 'edit-points';

/** Takes the tool that edits the points of the shape or path selected. */
export function PointsButton({ photoId }: { photoId: string }) {
  const t = useT();
  const tool = toolOf(POINTS);
  if (!tool) return null;
  const { icon: Icon, name } = tool;
  return (
    <Button
      variant="outline"
      data-edit-points
      onClick={() => pressTool(photoId, POINTS)}
      className="h-9 w-full justify-start gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
    >
      <Icon className="size-4 text-muted-foreground" />
      {t(name)}
    </Button>
  );
}
