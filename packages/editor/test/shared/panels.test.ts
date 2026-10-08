import { ImageIcon } from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';

import { definePanel, Place, registerPanels } from '../../src/shared/panels';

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
});
