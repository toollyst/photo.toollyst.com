import { LayoutGridIcon } from 'lucide-react';
import { definePanel } from '../../shared/panels';
import { ToolsPanel } from './ui/tools-panel';

/** What can be added: tools, elements and recipes. */
export const toolsPanel = definePanel({
  id: 'tools',
  title: 'Tools',
  icon: LayoutGridIcon,
  mobileTab: true,
  places: { 'right-top': ToolsPanel },
});
