import { definePanel, msg } from '@photo/editor';
import { HouseIcon } from 'lucide-react';

import { LOOK_KEY_GROUP } from '../../features/look';
import { LIBRARY_KEY_GROUP } from '../../shared/model/marks';
import { HomeBoot } from './ui/home-boot';
import { HomeDialogs } from './ui/home-dialogs';
import { HomeScreen } from './ui/home-screen';

/** Home: the studio's screen while nothing is open, and its dialogs. */
export const homePanel = definePanel({
  id: 'home',
  title: msg('Home'),
  icon: HouseIcon,
  boot: HomeBoot,
  places: { home: HomeScreen },
  overlay: HomeDialogs,
  keys: [LIBRARY_KEY_GROUP, LOOK_KEY_GROUP],
});
