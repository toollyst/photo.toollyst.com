import { type HeldTool, msg } from '@photo/editor';
import {
  CuboidIcon,
  PersonStandingIcon,
  PinIcon,
  ScanFaceIcon,
  SplinePointerIcon,
} from 'lucide-react';

import { LiquifyMore, LiquifyOptions, LiquifyRow } from '../ui/liquify-options';
import { LiquifyStage } from '../ui/liquify-stage';
import {
  BodyOptions,
  BodyRow,
  FaceOptions,
  FaceRow,
  PeopleMore,
} from '../ui/people-options';
import { BodyStage, FaceStage } from '../ui/people-stage';
import { PinsMore, PinsOptions, PinsRow } from '../ui/pins-options';
import { PinsStage } from '../ui/pins-stage';
import { PlanesMore, PlanesOptions, PlanesRow } from '../ui/planes-options';
import { PlanesStage } from '../ui/planes-stage';
import { pickPin } from './pins';
import { setPlanesHand } from './planes';
import { BODIES, FACES, LIQUIFY, PINS, PLANES, useLiquify } from './settings';

/** The tools that move the photo by hand, in the order they stand. */
export const RESHAPE_TOOLS: readonly HeldTool[] = [
  {
    kind: 'held',
    id: LIQUIFY,
    name: msg('Liquify'),
    group: 'reshape',
    icon: SplinePointerIcon,
    keys: ['shift+mod+x'],
    on: 'photo',
    Options: LiquifyOptions,
    Row: LiquifyRow,
    RowEnd: LiquifyMore,
    Stage: LiquifyStage,
    onTake: () => useLiquify.setState({ back: false }),
  },
  {
    kind: 'held',
    id: FACES,
    name: msg('Reshape a face'),
    group: 'reshape',
    icon: ScanFaceIcon,
    keys: [],
    on: 'photo',
    Options: FaceOptions,
    Row: FaceRow,
    RowEnd: PeopleMore,
    Stage: FaceStage,
  },
  {
    kind: 'held',
    id: BODIES,
    name: msg('Reshape a body'),
    group: 'reshape',
    icon: PersonStandingIcon,
    keys: [],
    on: 'photo',
    Options: BodyOptions,
    Row: BodyRow,
    RowEnd: PeopleMore,
    Stage: BodyStage,
  },
  {
    kind: 'held',
    id: PINS,
    name: msg('Puppet pins'),
    group: 'reshape',
    icon: PinIcon,
    keys: [],
    on: 'photo',
    Options: PinsOptions,
    Row: PinsRow,
    RowEnd: PinsMore,
    Stage: PinsStage,
    onTake: (photoId) => pickPin(photoId, null),
  },
  {
    kind: 'held',
    id: PLANES,
    name: msg('Perspective planes'),
    group: 'reshape',
    icon: CuboidIcon,
    keys: [],
    on: 'photo',
    Options: PlanesOptions,
    Row: PlanesRow,
    RowEnd: PlanesMore,
    Stage: PlanesStage,
    onTake: (photoId) => setPlanesHand(photoId, { picked: null }),
  },
];
