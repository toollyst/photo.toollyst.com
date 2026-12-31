import { type KeyCommand, msg } from '@photo/editor';

/** The timeline, open or away. */
export const MOTION_KEY: KeyCommand = {
  id: 'view.motion',
  what: msg('Timeline'),
  keys: ['alt+t'],
};
