// Korean. A text's key is its English, exactly as the code says it
// (`t('Download')`); `{name}` places stay as they are. One file per part of
// the code that says the texts, merged here; test/complete.test.ts fails when
// a text in the code has no Korean, or two files disagree about one.

import { distributionWeb } from './distribution-web';
import { editorBeginner } from './editor-beginner';
import { editorCanvas } from './editor-canvas';
import { editorForms } from './editor-forms';
import { editorHome } from './editor-home';
import { editorLayers } from './editor-layers';
import { editorPhoto } from './editor-photo';
import { editorPhotos } from './editor-photos';
import { editorProperties } from './editor-properties';
import { editorQuick } from './editor-quick';
import { editorRecipes } from './editor-recipes';
import { editorSamples } from './editor-samples';
import { editorShell } from './editor-shell';
import { editorTools } from './editor-tools';
import { engine } from './engine';
import { site } from './site';
import { tools } from './tools';

export type { Messages } from './messages';

/** The sets by where their texts are said. */
export const koSets = {
  'editor-shell': editorShell,
  'editor-photo': editorPhoto,
  'editor-home': editorHome,
  'editor-forms': editorForms,
  'editor-recipes': editorRecipes,
  'editor-canvas': editorCanvas,
  'editor-layers': editorLayers,
  'editor-photos': editorPhotos,
  'editor-properties': editorProperties,
  'editor-quick': editorQuick,
  'editor-samples': editorSamples,
  'editor-tools': editorTools,
  'editor-beginner': editorBeginner,
  'distribution-web': distributionWeb,
  site,
  engine,
  tools,
};

export const ko = Object.assign({}, ...Object.values(koSets)) as Record<
  string,
  string
>;
