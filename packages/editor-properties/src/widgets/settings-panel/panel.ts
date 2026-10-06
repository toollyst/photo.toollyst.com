import { definePanel, msg } from '@photo/editor';
import { SlidersHorizontalIcon } from 'lucide-react';
import { SettingsPanel } from './ui/settings-panel';

/** The settings of what is selected. */
export const propertiesPanel = definePanel({
  // "settings" in code and in saved layouts; people see Properties.
  id: 'settings',
  title: msg('Properties'),
  icon: SlidersHorizontalIcon,
  mobileTab: true,
  places: { 'right-bottom': SettingsPanel },
});
