import { type KeyCommand, msg } from '@photo/editor';

/** The timeline, open or away. */
export const MOTION_KEY: KeyCommand = {
  id: 'view.motion',
  what: msg('Timeline'),
  keys: ['alt+t'],
};

/** Clips cut in two where the playhead is, the timeline opened for it. */
export const SPLIT_KEY: KeyCommand = {
  id: 'motion.split',
  what: msg('Split here'),
  keys: ['alt+s'],
};
