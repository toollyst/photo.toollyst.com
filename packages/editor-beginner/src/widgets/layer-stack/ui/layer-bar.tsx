'use client';

import { listedAs, showLayers } from '@photo/doc';
import {
  cn,
  LAYER_KEYS,
  type Photo,
  runLayerAction,
  useKeyLabels,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { IconButton } from '@photo/ui-fields';
import {
  EyeIcon,
  EyeOffIcon,
  GroupIcon,
  LockIcon,
  LockOpenIcon,
} from 'lucide-react';

import { selectedLayers } from '../../../shared/model/layer-actions';
import { MixButton } from './mix-button';

/**
 * Under the list, what is set most of the layers selected, all together:
 * how they are laid, and whether they are grouped, locked and shown. As
 * tall and in the same places whatever is selected.
 */
export function LayerBar({
  photo,
  picked,
  className,
}: {
  photo: Photo;
  picked: readonly string[] | null;
  className?: string;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const ids = selectedLayers(photo, picked);
  const layers = ids.flatMap((id) => {
    const listed = listedAs(photo, id);
    return (
      photo.groups[listed] ??
      photo.steps.find((step) => step.id === listed) ??
      []
    );
  });
  const none = !layers.length;
  const locked = !none && layers.every((layer) => layer.locked);
  const shown = none || layers.some((layer) => layer.enabled);
  const TILE = 'size-7 rounded-md pointer-coarse:size-11';
  return (
    <div
      role="toolbar"
      aria-label={t('Layers selected')}
      className={cn(
        'flex h-9 shrink-0 items-center gap-0.5 border-t px-1.5 pointer-coarse:h-12',
        className,
      )}
    >
      <MixButton photo={photo} ids={ids} />
      <IconButton
        label={t('Group layers')}
        shortcut={keyOf(LAYER_KEYS.group.id)}
        disabled={none}
        onClick={() => runLayerAction(photo.id, 'group')}
        icon={<GroupIcon className="size-3.5" />}
        className={cn(
          TILE,
          // In the narrowest its place is the mix's.
          '@max-[17rem]/layers:hidden',
        )}
      />
      <IconButton
        label={locked ? t('Unlock') : t('Lock')}
        shortcut={keyOf(LAYER_KEYS.lock.id)}
        disabled={none}
        onClick={() => runLayerAction(photo.id, 'lock')}
        icon={
          locked ? (
            <LockIcon className="size-3.5" />
          ) : (
            <LockOpenIcon className="size-3.5" />
          )
        }
        className={TILE}
      />
      <IconButton
        label={shown ? t('Hide') : t('Show')}
        disabled={none}
        onClick={() =>
          usePhotoStore.getState().edit(photo.id, (now) => showLayers(now, ids))
        }
        icon={
          shown ? (
            <EyeIcon className="size-3.5" />
          ) : (
            <EyeOffIcon className="size-3.5" />
          )
        }
        className={TILE}
      />
    </div>
  );
}
