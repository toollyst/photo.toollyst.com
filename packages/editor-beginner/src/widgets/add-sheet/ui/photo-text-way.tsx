import { toolOf, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import { pressTool } from '../../../shared/lib/photo-layers';
import { PHOTO_TEXT } from '../../../shared/model/tools/photo-text';

/** Under the texts to add: the way to the text that is in the photo already. */
export function PhotoTextWay({ photoId }: { photoId: string }) {
  const t = useT();
  const tool = toolOf(PHOTO_TEXT);
  if (!tool) return null;
  return (
    <Button
      variant="outline"
      data-photo-text-way
      onClick={() => pressTool(photoId, tool.id)}
      className="col-span-full h-11 justify-start gap-2 rounded-lg px-3 text-(length:--text-ui) font-normal"
    >
      <tool.icon className="size-4 text-muted-foreground" />
      {t('Edit text in photo')}
    </Button>
  );
}
