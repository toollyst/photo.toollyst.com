import { type HeldTool, msg } from '@photo/editor';
import { FrameIcon } from 'lucide-react';

import { OptionsTile } from '../../../shared/ui/ways';
import { ArtboardOptions, ArtboardRow } from '../ui/artboard-options';
import { ArtboardStage } from '../ui/artboard-stage';
import { pickArtboards } from './artboards';

/** Pages on the canvas: drawn, moved with what is on them, copied, sized and laid out. */
export const artboardTool: HeldTool = {
  kind: 'held',
  id: 'artboard',
  name: msg('Artboard'),
  group: 'crop',
  icon: FrameIcon,
  keys: ['shift+a'],
  on: 'photo',
  Options: ArtboardOptions,
  Row: ArtboardRow,
  RowEnd: OptionsTile,
  Stage: ArtboardStage,
  onPutDown: (photoId) => pickArtboards(photoId, []),
};
