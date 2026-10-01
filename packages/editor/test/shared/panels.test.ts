import { ImageIcon } from 'lucide-react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  definePanel,
  mobileTabs,
  registerPanels,
  windowPanels,
} from '../../src/shared/panels';

const Nothing = () => null;
const panel = (
  id: string,
  places: Parameters<typeof definePanel>[0]['places'],
  mobileTab = false,
) =>
  definePanel({
    id,
    title: id.toUpperCase(),
    icon: ImageIcon,
    mobileTab,
    places,
  });

afterEach(() => registerPanels([]));

describe('the panel registry', () => {
  it('lists docked windows in order, with their side and key', () => {
    registerPanels([
      panel('photos', { 'left-top': Nothing }, true),
      panel('canvas', { stage: Nothing }, true),
      panel('steps', { 'left-bottom': Nothing }),
      panel('tools', { 'right-top': Nothing }, true),
    ]);
    expect(windowPanels()).toEqual([
      { id: 'photos', title: 'PHOTOS', side: 'left', shortcut: '⇧⌘1' },
      { id: 'steps', title: 'STEPS', side: 'left', shortcut: '⇧⌘2' },
      { id: 'tools', title: 'TOOLS', side: 'right', shortcut: '⇧⌘3' },
    ]);
  });

  it('gives a phone tab only to the panels that ask for one', () => {
    registerPanels([
      panel('photos', { 'left-top': Nothing }, true),
      panel('steps', { 'left-bottom': Nothing }),
      panel('canvas', { stage: Nothing }, true),
    ]);
    expect(mobileTabs().map((tab) => tab.id)).toEqual(['photos', 'canvas']);
  });
});
