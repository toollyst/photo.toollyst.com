import { ImageIcon } from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  definePanel,
  laterPanel,
  loadPanels,
  Place,
  panels,
  registerPanels,
  usePlaceComing,
  whenPanelsChange,
} from '../../src/shared/panels';

const panel = (
  id: string,
  places: Parameters<typeof definePanel>[0]['places'],
) => definePanel({ id, title: id.toUpperCase(), icon: ImageIcon, places });

afterEach(() => registerPanels([]));

describe('the panel registry', () => {
  it('stacks every layer over the editor, and gives other places one panel', () => {
    const says = (word: string) => () => createElement('i', null, word);
    registerPanels([
      panel('agents', { overlay: says('ai'), editor: says('one') }),
      panel('replay', { overlay: says('replay'), editor: says('two') }),
    ]);
    const shown = (place: 'overlay' | 'editor') =>
      renderToStaticMarkup(createElement(Place, { name: place, photoId: 'p' }));
    expect(shown('overlay')).toBe('<i>ai</i><i>replay</i>');
    expect(shown('editor')).toBe('<i>one</i>');
  });

  it('waits for a panel that comes later, asks for it once, and puts it where it was registered', async () => {
    const says = (word: string) => () => createElement('i', null, word);
    const load = vi.fn(async () => panel('editor', { editor: says('it') }));
    registerPanels([
      panel('home', { overlay: says('home') }),
      laterPanel({ fills: ['editor'], load }),
      panel('agents', { overlay: says('ai') }),
    ]);
    const shown = () =>
      renderToStaticMarkup(
        createElement(() =>
          usePlaceComing('editor')
            ? 'coming'
            : createElement(Place, { name: 'editor', photoId: 'p' }),
        ),
      );
    expect(shown()).toBe('coming');
    expect(panels().map(({ id }) => id)).toEqual(['home', 'agents']);
    const told = vi.fn();
    const stop = whenPanelsChange(told);
    await Promise.all([loadPanels(), loadPanels()]);
    await loadPanels();
    stop();
    expect(load).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledTimes(1);
    expect(shown()).toBe('<i>it</i>');
    expect(panels().map(({ id }) => id)).toEqual(['home', 'editor', 'agents']);
  });
});
