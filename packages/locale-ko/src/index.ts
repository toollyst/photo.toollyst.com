// Korean. A text's key is its English, exactly as the code says it
// (`t('Download')`); `{name}` places stay as they are. One file per part of
// the code that says the texts, merged here; test/complete.test.ts fails when
// a text in the code has no Korean, or two files disagree about one.

import { distributionWeb } from './distribution-web';
import { editorBeginner } from './editor-beginner';
import { editorFinder } from './editor-finder';
import { editorForms } from './editor-forms';
import { editorHome } from './editor-home';
import { editorMerge } from './editor-merge';
import { editorMotion } from './editor-motion';
import { editorPhoto } from './editor-photo';
import { editorShell } from './editor-shell';
import { engine } from './engine';
import { features } from './features';
import { history } from './history';
import { site } from './site';
import { tools } from './tools';

/** The sets by where their texts are said. */
export const koSets = {
  'editor-shell': editorShell,
  'editor-photo': editorPhoto,
  'editor-home': editorHome,
  'editor-merge': editorMerge,
  'editor-motion': editorMotion,
  'editor-finder': editorFinder,
  'editor-forms': editorForms,
  'editor-beginner': editorBeginner,
  'distribution-web': distributionWeb,
  site,
  engine,
  features,
  history,
  tools,
};

export const ko = Object.assign({}, ...Object.values(koSets)) as Record<
  string,
  string
>;
