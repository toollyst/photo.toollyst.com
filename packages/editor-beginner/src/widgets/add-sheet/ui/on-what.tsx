'use client';

import { type Photo, usePhotoStore, useT } from '@photo/editor';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';

import { useUses } from '../../../shared/model/tools/area-work';

/** What an adjustment of the selection changes there, by its name. */
function Changes({ photo }: { photo: Photo }) {
  const t = useT();
  const uses = useUses(photo);
  const name = uses?.adjust.name;
  return (
    <p className="m-0 min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
      {!uses
        ? t('Drawing what is selected…')
        : name
          ? t('‘{name}’ and what is under it', { name: t(name) })
          : t('Photo')}
    </p>
  );
}

/**
 * While a part of the photo is selected: whether what is added changes only
 * that part, and of what, or all of the photo.
 */
export function OnWhat({
  photoId,
  here,
  onChange,
}: {
  photoId: string;
  here: boolean;
  onChange: (here: boolean) => void;
}) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  if (!photo) return null;
  return (
    <div
      data-add-on={here ? 'here' : 'whole'}
      className="flex shrink-0 items-center gap-3"
    >
      <ToggleGroup
        variant="outline"
        size="sm"
        value={[here ? 'here' : 'whole']}
        onValueChange={(next: string[]) => {
          if (next.length) onChange(next[0] === 'here');
        }}
        aria-label={t('What is added changes')}
      >
        {[
          { id: 'here', name: t('Only the selection') },
          { id: 'whole', name: t('The whole photo') },
        ].map(({ id, name }) => (
          <ToggleGroupItem
            key={id}
            value={id}
            className="text-xs whitespace-nowrap pointer-coarse:h-11"
          >
            {name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {here ? <Changes photo={photo} /> : null}
    </div>
  );
}
