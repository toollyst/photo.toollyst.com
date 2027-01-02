import { BOARD_TOOL } from '@photo/doc';
import { layerStyle, STYLE_PROPS } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

/*
 * A layer's style (Photoshop's layer effects) as an agent sets and reads
 * it: values of the layer, set by its id, said on help("styles").
 */

describe('layer styles', () => {
  test('are set on a layer by its id and read beside its line', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const { layerId } = (
      await call('add_layer', {
        photoId: null,
        toolId: 'layer:text',
        values: { text: 'SALE' },
        layerId: null,
      })
    ).data;
    // A layer without a style reads as before: no style values.
    const plain = await call('get_photo', { photoId: null, detail: 'layers' });
    expect(plain.text).not.toContain('style');

    await call('set_values', {
      photoId: null,
      stepId: layerId,
      values: {
        styleShadow: true,
        styleShadowDistance: 2,
        styleStroke: true,
        styleStrokeColor: '#ffffff',
        styleStrokeWidth: 1,
      },
      props: null,
    });
    const own = window.committed
      .get('beach.jpg')
      ?.steps.find(
        (step) => step.groupId === layerId && step.toolId === BOARD_TOOL,
      );
    expect(layerStyle(own?.values ?? {})).toMatchObject({
      dropShadow: [{ distance: 2 }],
      stroke: [{ color: '#ffffff', width: 1, position: 'outside' }],
    });
    const read = (await call('get_photo', { photoId: null, detail: 'layers' }))
      .data;
    const layer = (read.layers as { groupId: string; values?: object }[]).find(
      (each) => each.groupId === layerId,
    );
    expect(layer?.values).toEqual({
      styleShadow: true,
      styleShadowDistance: 2,
      styleStroke: true,
      styleStrokeColor: '#ffffff',
      styleStrokeWidth: 1,
    });
  });

  test('are named on a layer’s page and said on help("styles")', async () => {
    const { help } = await connectAgent(createMemoryWindow());
    const board = await help(BOARD_TOOL);
    expect(board).toContain('help("styles")');
    // Folded: the layer's page names the values, it doesn't say them.
    expect(board).not.toContain('  styleShadow?: ');
    const styles = await help('styles');
    for (const key of Object.keys(STYLE_PROPS)) {
      // A pattern's picture comes from the swatches tool, not typed.
      if (key.endsWith('PatternImage')) continue;
      expect(styles, key).toContain(`  ${key}?: `);
    }
    expect(await help('layer styles')).toBe(styles);
  });
});
