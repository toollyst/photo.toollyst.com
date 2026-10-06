import { definePanel, msg } from '@photo/editor';
import { LayoutGridIcon } from 'lucide-react';
import { StarredBootScript } from '../../features/starred';
import { ToolsCommands } from './ui/tools-commands';
import { ToolsPanel } from './ui/tools-panel';

/** What can be added: tools, elements and recipes. */
export const toolsPanel = definePanel({
  id: 'tools',
  title: msg('Tools'),
  icon: LayoutGridIcon,
  mobileTab: true,
  places: { 'right-top': ToolsPanel },
  commands: ToolsCommands,
  // Starred tools show from the first paint.
  boot: StarredBootScript,
});
