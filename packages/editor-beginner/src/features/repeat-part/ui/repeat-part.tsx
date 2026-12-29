'use client';

import { REPEAT_TOOL, repeatLayer, type Step } from '@photo/doc';
import {
  layerFrame,
  msg,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { RepeatMode } from '@photo/engine';
import { FlipHorizontal2Icon, Grid3x3Icon, LoaderIcon } from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { Says, type WayOf, Ways } from '../../../shared/ui/ways';

const REPEAT_WAYS: readonly WayOf<RepeatMode>[] = [
  {
    way: 'radial',
    name: msg('Radial'),
    icon: LoaderIcon,
    says: msg('Drag the middle of the circle on the photo.'),
  },
  {
    way: 'grid',
    name: msg('Grid'),
    icon: Grid3x3Icon,
    says: msg('Drag the next copy on the photo: every one goes as far.'),
  },
  {
    way: 'mirror',
    name: msg('Mirror'),
    icon: FlipHorizontal2Icon,
    says: msg('Drag the line on the photo, or an end of it to turn it.'),
  },
];

/** How what is on the layer is drawn again, and what is dragged on the photo for it. */
function RepeatPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const mode = (step.values.mode as RepeatMode | undefined) ?? 'radial';
  const says = REPEAT_WAYS.find(({ way }) => way === mode)?.says ?? '';
  return (
    <div className="grid grid-cols-1 gap-2">
      <div
        role="toolbar"
        aria-label={t('Repeat')}
        className="flex flex-wrap gap-1"
      >
        <Ways
          ways={REPEAT_WAYS}
          now={mode}
          onPick={(way) =>
            usePhotoStore
              .getState()
              .edit(photo.id, (now) =>
                repeatLayer(now, step.id, way, layerFrame(now)),
              )
          }
        />
      </div>
      <Says>{t(says)}</Says>
    </div>
  );
}

export const repeatPart: OwnPart = {
  id: 'repeat',
  when: ({ toolId }) => toolId === REPEAT_TOOL,
  Part: RepeatPart,
  omit: ['mode'],
};
