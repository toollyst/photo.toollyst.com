import { type HeldTool, msg } from '@photo/editor';
import { PaintBucketIcon } from 'lucide-react';

import { OptionsTile } from '../../../shared/ui/ways';
import { BucketOptions, BucketRow } from '../ui/options';
import { BucketStage } from '../ui/stage';
import { BUCKET } from './bucket';

/** The spaces and lines of a drawing painted by a press. */
export const paintBucketTool: HeldTool = {
  id: BUCKET,
  name: msg('Paint bucket'),
  icon: PaintBucketIcon,
  keys: ['shift+k'],
  kind: 'held',
  group: 'draw',
  on: 'selected',
  Options: BucketOptions,
  Row: BucketRow,
  RowEnd: OptionsTile,
  Stage: ({ photoId }) => <BucketStage photoId={photoId} />,
};
