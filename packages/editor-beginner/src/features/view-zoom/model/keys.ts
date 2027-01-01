import { type KeyCommand, msg } from '@photo/editor';

/** The view's commands in the keymap, Photoshop's keys by default. */
export const VIEW_KEYS = {
  zoomIn: { id: 'view.zoom-in', what: msg('Zoom in'), keys: ['mod+='] },
  zoomOut: { id: 'view.zoom-out', what: msg('Zoom out'), keys: ['mod+-'] },
  whole: {
    id: 'view.actual',
    what: msg('Actual pixels, 100%'),
    keys: ['mod+1'],
  },
  fit: { id: 'view.fit', what: msg('Fit on screen'), keys: ['mod+0'] },
  mirror: { id: 'view.mirror', what: msg('Mirror the view'), keys: [] },
  upright: {
    id: 'view.upright',
    what: msg('Stand the view upright'),
    keys: [],
  },
  /** Held: the hand while the key is down. */
  hand: { id: 'view.hand', what: msg('Hand while held'), keys: ['space'] },
} satisfies Record<string, KeyCommand>;
