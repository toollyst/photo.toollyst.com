'use client';

import {
  layerFrame,
  msg,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { HelpTip } from '@photo/ui-fields';
import { RotateCcwIcon, SlidersHorizontalIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { openOptions } from '../../../shared/model/column';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { RetouchAimLine } from '../../../shared/ui/stage/aim-line';
import { ToolSwitch } from '../../../shared/ui/tool-switch';
import { undoAll } from '../model/liquify';

export const ICON = 'size-4';

/** What the switch between the tools of the group is said by. */
export const RESHAPING = {
  group: 'reshape',
  label: msg('Reshaping tools'),
} as const;

export const usePhotoOf = (photoId: string) =>
  usePhotoStore((s) => s.photos[photoId]);

export const frameOf = (photo: Photo) => layerFrame(photo);

/** The tools of the group, what the one in hand works on, and how it does. */
export function Head({
  photo,
  tool,
  about,
}: {
  photo: Photo;
  tool: string;
  about: readonly string[];
}) {
  const t = useT();
  return (
    <>
      <ToolSwitch photoId={photo.id} tool={tool} {...RESHAPING} />
      <div className="flex min-w-0 items-start gap-1.5">
        <div className="min-w-0 flex-1">
          <RetouchAimLine photo={photo} />
        </div>
        <HelpTip label={t('How it works')}>
          {about.map((each) => (
            <p key={each} className="m-0">
              {t(each)}
            </p>
          ))}
        </HelpTip>
      </div>
    </>
  );
}

/** All a layer does taken back: one undo. */
export function TakeAllBack({
  photoId,
  stepId,
  label,
}: {
  photoId: string;
  stepId: string | null;
  /** What the undo is called. */
  label: string;
}) {
  const t = useT();
  return (
    <BarChip
      data-reshape-undo
      disabled={!stepId}
      onClick={() => stepId && undoAll(photoId, stepId, label)}
      className="justify-self-start"
    >
      <RotateCcwIcon />
      {t('Take all of it back')}
    </BarChip>
  );
}

/** What stays beside Done in a phone's row. */
export function RowMore({
  photoId,
  children,
}: {
  photoId: string;
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <>
      {children}
      <BarTile
        label={t('Options')}
        onClick={() => openOptions(photoId)}
        icon={<SlidersHorizontalIcon className={ICON} />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </>
  );
}
