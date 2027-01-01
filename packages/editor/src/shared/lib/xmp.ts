import {
  type ColorLabel,
  exportedKeywords,
  type KeywordEntry,
  type PhotoInfo,
} from '@photo/doc';

/*
 * What the person said about a photo as XMP, as Lightroom writes it: title,
 * caption, creator, copyright and keywords (Dublin Core), the keywords with
 * what the Keyword List puts them under and their synonyms and their paths
 * as Lightroom's hierarchical subject, its stars and its label. Only what
 * they said; never the camera, date or place (a file we draw has none; an
 * unedited photo's is the file it was opened from, with its own, kept from
 * an AI told none by `fileWithoutPlace`). `file-info.ts` puts it in files.
 */

/** What a file says of a photo. */
export type Said = {
  title: string | null;
  caption: string | null;
  creator: string | null;
  copyright: string | null;
  /** With their parents and synonyms. */
  keywords: string[];
  /** "Places|Europe|Paris". */
  paths: string[];
  rating: number;
  label: ColorLabel | null;
};

/** What a file carries of what was said; null when it is nothing. */
export function saidOf(
  info: PhotoInfo | undefined,
  keywordList: readonly KeywordEntry[] = [],
): Said | null {
  if (!info) return null;
  const { title, caption, creator, copyright, rating, label } = info;
  const { subjects, paths } = exportedKeywords(keywordList, info.keywords);
  const said: Said = {
    title,
    caption,
    creator,
    copyright,
    keywords: subjects,
    paths,
    rating,
    label,
  };
  return title ||
    caption ||
    creator ||
    copyright ||
    subjects.length ||
    rating ||
    label
    ? said
    : null;
}

const escapeXml = (text: string) =>
  text
    // XML has no place for most control characters, however they are written.
    // biome-ignore lint/suspicious/noControlCharactersInRegex: those are what is taken out
    .replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const alt = (name: string, text: string) =>
  `<dc:${name}><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(text)}</rdf:li></rdf:Alt></dc:${name}>`;

const list = (
  name: string,
  kind: 'Seq' | 'Bag',
  items: readonly string[],
  space = 'dc',
) =>
  `<${space}:${name}><rdf:${kind}>${items
    .map((item) => `<rdf:li>${escapeXml(item)}</rdf:li>`)
    .join('')}</rdf:${kind}></${space}:${name}>`;

const SPACES: Record<string, string> = {
  dc: 'http://purl.org/dc/elements/1.1/',
  lr: 'http://ns.adobe.com/lightroom/1.0/',
  xmp: 'http://ns.adobe.com/xap/1.0/',
  xmpNote: 'http://ns.adobe.com/xmp/note/',
};

/** Properties as one description, with the names they are in. */
export function described(parts: readonly string[]): string {
  const said = parts.join('');
  const spaces = Object.entries(SPACES)
    .filter(([space]) => said.includes(`<${space}:`))
    .map(([space, name]) => ` xmlns:${space}="${name}"`);
  return `<rdf:Description rdf:about=""${spaces.join('')}>${said}</rdf:Description>`;
}

const packed = (parts: readonly string[]) =>
  [
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    described(parts),
    '</rdf:RDF></x:xmpmeta>',
  ].join('');

/** The properties: the words, and the keywords, which may be many. */
export function xmpParts(said: Said): { words: string[]; keywords: string[] } {
  const { title, caption, creator, copyright, keywords, paths } = said;
  return {
    words: [
      said.rating && `<xmp:Rating>${said.rating}</xmp:Rating>`,
      said.label &&
        `<xmp:Label>${said.label[0].toUpperCase()}${said.label.slice(1)}</xmp:Label>`,
      title && alt('title', title),
      caption && alt('description', caption),
      creator && list('creator', 'Seq', [creator]),
      copyright && alt('rights', copyright),
    ].filter((part): part is string => !!part),
    keywords: [
      keywords.length > 0 && list('subject', 'Bag', keywords),
      paths.length > 0 && list('hierarchicalSubject', 'Bag', paths, 'lr'),
    ].filter((part): part is string => !!part),
  };
}

/** Properties as a whole packet. */
export const packetOf = (parts: readonly string[]) =>
  `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>${packed(parts)}<?xpacket end="w"?>`;

/** Properties as what is too long for one of a JPEG's segments. */
export const extendedOf = (parts: readonly string[]) => packed(parts);

/** What the first segment says of the rest: which it is, by its MD5. */
export const extendedNote = (guid: string) =>
  `<xmpNote:HasExtendedXMP>${guid}</xmpNote:HasExtendedXMP>`;

/** The XMP packet for what was said; null when nothing a file carries was. */
export function xmpPacket(
  info: PhotoInfo | undefined,
  keywordList: readonly KeywordEntry[] = [],
): string | null {
  const said = saidOf(info, keywordList);
  if (!said) return null;
  const { words, keywords } = xmpParts(said);
  return packetOf([...words, ...keywords]);
}
