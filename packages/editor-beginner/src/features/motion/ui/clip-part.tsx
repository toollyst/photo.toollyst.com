'use client';

import { mediaClips, VIDEO_TOOL } from '@photo/doc';
import { msg } from '@photo/editor';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { ClipFields } from './clip-fields';

/** A video in the column: how it plays. Its file and where it starts in it are the timeline's. */
export const clipPart: OwnPart = {
  id: 'clip',
  name: msg('How it plays'),
  when: (step) => step.toolId === VIDEO_TOOL,
  Part: ({ photo, step }) => (
    <ClipFields
      photo={photo}
      clips={mediaClips(photo).filter(({ stepId }) => stepId === step.id)}
    />
  ),
  omit: [
    'video',
    'asset',
    'inPoint',
    'length',
    'speed',
    'keepsPitch',
    'volume',
  ],
};
