import { type HeldTool, msg } from '@photo/editor';
import { CupSodaIcon } from 'lucide-react';

import { MOCKUP } from '../../../shared/model/tools/mockup';
import { OptionsTile } from '../../../shared/ui/ways';
import { MockupOptions, MockupRow } from '../ui/options';
import { MockupStage } from '../ui/stage';
import { canLay, useMockupHand } from './mockup';

/** Lays what is selected on a cup, a box, a sign or a shirt in the photo, and slides it there. */
export const mockupTool: HeldTool = {
  id: MOCKUP,
  name: msg('Mockup'),
  icon: CupSodaIcon,
  kind: 'held',
  // Its button is with the values of what is selected.
  group: 'color',
  keys: [],
  on: 'selected',
  fits: canLay,
  stays: canLay,
  onTake: () => useMockupHand.setState({ hand: 'art' }),
  Options: MockupOptions,
  Row: MockupRow,
  RowEnd: OptionsTile,
  Stage: MockupStage,
};
