import { definePanel, msg } from '@photo/editor';
import { HouseIcon } from 'lucide-react';

import { HomeDialogs } from './ui/home-dialogs';
import { HomeScreen } from './ui/home-screen';

/** Home: the studio's screen while nothing is open, and its dialogs. */
export const homePanel = definePanel({
  id: 'home',
  title: msg('Home'),
  icon: HouseIcon,
  places: { home: HomeScreen },
  overlay: HomeDialogs,
  shortcuts: {
    title: msg('Home'),
    keys: [
      ['⌘O', msg('Open a photo')],
      ['⌘N', msg('New canvas')],
    ],
  },
});
