import {
  CpuIcon,
  GlobeIcon,
  HistoryIcon,
  InfoIcon,
  KeyboardIcon,
} from 'lucide-react';

import { hostLocales } from '../../../shared/host';
import { msg } from '../../../shared/i18n';
import { panels } from '../../../shared/panels';
import type { SettingsSection } from '../../../shared/settings';
import { AboutPane } from '../ui/about-pane';
import { DeviceBadge, DevicePane } from '../ui/device-pane';
import { GeneralPane } from '../ui/general-pane';
import { KeysPane } from '../ui/keys-pane';
import { WorkPane } from '../ui/work-pane';

const NEUTRAL = 'bg-foreground/10';

const GENERAL: SettingsSection = {
  id: 'general',
  title: msg('General'),
  icon: GlobeIcon,
  tint: NEUTRAL,
  order: 0,
  Pane: GeneralPane,
};

/** The editor's own sections; General only where there is a language to pick. */
const OWN: SettingsSection[] = [
  {
    id: 'device',
    title: msg('On this device'),
    icon: CpuIcon,
    tint: 'bg-success/45',
    order: 20,
    Badge: DeviceBadge,
    Pane: DevicePane,
  },
  {
    id: 'work',
    title: msg('Your work'),
    icon: HistoryIcon,
    tint: 'bg-warning/45',
    order: 30,
    Pane: WorkPane,
  },
  {
    id: 'keys',
    title: msg('Keys'),
    icon: KeyboardIcon,
    tint: NEUTRAL,
    order: 40,
    Pane: KeysPane,
  },
  {
    id: 'about',
    title: msg('About'),
    icon: InfoIcon,
    tint: NEUTRAL,
    order: 90,
    Pane: AboutPane,
  },
];

/** Every section, the panels' with the editor's, in order. */
export function settingsSections(): SettingsSection[] {
  return [
    ...(hostLocales().length > 1 ? [GENERAL] : []),
    ...OWN,
    ...panels().flatMap((panel) => panel.settings ?? []),
  ].sort((a, b) => a.order - b.order);
}
