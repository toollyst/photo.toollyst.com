import { sha256 } from '../../models/fetch';

/*
 * Every family Google Fonts serves (1,908), as its own list names them:
 * Fontsource's copy on jsDelivr at a fixed version, checked against its
 * SHA-256. 28 KB on the way; loaded the first time a font is looked for, or
 * a text is set in a family that isn't one of those offered first.
 */

const URL_OF =
  'https://cdn.jsdelivr.net/npm/google-font-metadata@6.0.8/data/api-response.json';
const SHA256 =
  '2a6c23d5711386e9dd9c756a3c12f863b2f4056036614367646b6998c66c1f4e';

/** What a family looks like, as Google sorts them. */
export type FontKind =
  | 'sans-serif'
  | 'serif'
  | 'display'
  | 'handwriting'
  | 'monospace';

export type FontFamily = {
  family: string;
  kind: FontKind;
  /** The weights it has. */
  weights: number[];
  /** Whether it has italics. */
  italic: boolean;
  /** Whose letters it has: `latin`, `korean` … */
  scripts: string[];
};

type Entry = {
  family: string;
  variants: string[];
  subsets: string[];
  category: FontKind;
};

/** The list as it is served, read. */
export const readDirectory = (entries: readonly Entry[]): FontFamily[] =>
  entries.map(({ family, variants, subsets, category }) => {
    const weights = new Set(
      variants.map((variant) => Number.parseInt(variant, 10) || 400),
    );
    return {
      family,
      kind: category,
      weights: [...weights].sort((a, b) => a - b),
      italic: variants.some((variant) => variant.endsWith('italic')),
      scripts: subsets,
    };
  });

let loading: Promise<FontFamily[]> | null = null;

/** All of them, by name; none while there is no connection: asked again, it loads again. */
export function fontDirectory(): Promise<FontFamily[]> {
  loading ??= (async () => {
    const response = await fetch(URL_OF);
    if (!response.ok) throw new Error(`The font list: ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if ((await sha256(bytes)) !== SHA256) {
      throw new Error('The font list is not the file it should be.');
    }
    return readDirectory(JSON.parse(new TextDecoder().decode(bytes)));
  })().catch(() => {
    loading = null;
    return [];
  });
  return loading;
}
