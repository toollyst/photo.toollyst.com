import type { KeywordEntry, PhotoInfo } from '@photo/doc';

import { packetOf, type Said, saidOf, xmpParts } from './xmp';

/*
 * What the person said of a photo, in the `.xmp` beside its file, where
 * other programs read it. Such a file is often another program's first (the
 * develop settings of Lightroom): only what was said here since it was last
 * written is changed in it, and every other byte stays.
 */

/** What goes beside a photo: what a file carries, and when and where it was taken when the person said so. */
export type Beside = Said & { taken: string | null; place: string | null };

const NOTHING: Beside = {
  title: null,
  caption: null,
  creator: null,
  copyright: null,
  keywords: [],
  paths: [],
  rating: 0,
  label: null,
  taken: null,
  place: null,
};

/** What is said of a photo, as it goes beside it. */
export function besideOf(
  info: PhotoInfo | undefined,
  keywordList: readonly KeywordEntry[] = [],
): Beside {
  const { location, taken } = info ?? {};
  return {
    ...NOTHING,
    ...saidOf(info, keywordList),
    taken: taken ?? null,
    place: location ? `${location.latitude},${location.longitude}` : null,
  };
}

// XML, kept as it is written: only what is asked for is taken apart.

type Attribute = { name: string; value: string; raw: string };
type Element = {
  kind: 'element';
  name: string;
  attributes: Attribute[];
  children: Node[];
  /** Written `<a/>`. */
  closed: boolean;
  /** What is before the end of its first tag ("\n  "). */
  space: string;
};
type Node = Element | { kind: 'text'; raw: string };

const TOKEN =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\/[^>]*>|<(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+/g;

/** A document's nodes; null when it isn't well formed. */
function parse(xml: string): Node[] | null {
  const top: Node[] = [];
  const open: Element[] = [];
  let read = 0;
  for (const token of xml.matchAll(TOKEN)) {
    const [raw] = token;
    if (token.index !== read) return null;
    read += raw.length;
    const into = open.at(-1)?.children ?? top;
    if (!raw.startsWith('<') || /^<[!?]/.test(raw)) {
      into.push({ kind: 'text', raw });
      continue;
    }
    if (raw.startsWith('</')) {
      const last = open.pop();
      if (last?.name !== raw.slice(2, -1).trim()) return null;
      continue;
    }
    const closed = raw.endsWith('/>');
    const inside = raw.slice(1, closed ? -2 : -1);
    const name = /^[^\s/>]+/.exec(inside)?.[0];
    if (!name) return null;
    const attributes: Attribute[] = [];
    let end = name.length;
    for (const found of inside
      .slice(name.length)
      .matchAll(/\s+([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attributes.push({
        name: found[1],
        value: found[2] ?? found[3] ?? '',
        raw: found[0],
      });
      end = name.length + found.index + found[0].length;
    }
    const element: Element = {
      kind: 'element',
      name,
      attributes,
      children: [],
      closed,
      space: inside.slice(end),
    };
    into.push(element);
    if (!closed) open.push(element);
  }
  return read === xml.length && !open.length ? top : null;
}

const written = (nodes: readonly Node[]): string =>
  nodes
    .map((node) => {
      if (node.kind === 'text') return node.raw;
      const start = `<${node.name}${node.attributes.map(({ raw }) => raw).join('')}${node.space}`;
      return node.closed && !node.children.length
        ? `${start}/>`
        : `${start}>${written(node.children)}</${node.name}>`;
    })
    .join('');

const SPACES: Record<string, string> = {
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  dc: 'http://purl.org/dc/elements/1.1/',
  lr: 'http://ns.adobe.com/lightroom/1.0/',
  xmp: 'http://ns.adobe.com/xap/1.0/',
  exif: 'http://ns.adobe.com/exif/1.0/',
  photoshop: 'http://ns.adobe.com/photoshop/1.0/',
};

type Names = ReadonlyMap<string, string>;

/** The names an element says for spaces, over those around it. */
function namesIn(element: Element, around: Names): Names {
  const own = element.attributes.filter(({ name }) =>
    name.startsWith('xmlns:'),
  );
  if (!own.length) return around;
  const names = new Map(around);
  for (const { name, value } of own) names.set(name.slice(6), value);
  return names;
}

/** Whether a name as it is written is this property ("dc:title"), whatever its space is called there. */
function isCalled(name: string, property: string, names: Names): boolean {
  const [space, local] = name.split(':');
  const [want, wanted] = property.split(':');
  return local === wanted && names.get(space) === SPACES[want];
}

type Description = { element: Element; names: Names };

/** The descriptions of the photo itself: those right in the RDF. */
function descriptionsIn(
  nodes: readonly Node[],
  around: Names = new Map(),
): Description[] {
  return nodes.flatMap((node): Description[] => {
    if (node.kind === 'text') return [];
    const names = namesIn(node, around);
    return isCalled(node.name, 'rdf:RDF', names)
      ? node.children.flatMap((child) => {
          if (child.kind === 'text') return [];
          const own = namesIn(child, names);
          return isCalled(child.name, 'rdf:Description', own)
            ? [{ element: child, names: own }]
            : [];
        })
      : descriptionsIn(node.children, names);
  });
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};
const plain = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, n, name) =>
    hex
      ? String.fromCodePoint(Number.parseInt(hex, 16))
      : n
        ? String.fromCodePoint(Number(n))
        : (ENTITIES[name] ?? all),
  );

const textIn = (nodes: readonly Node[]): string =>
  nodes
    .map((node) => (node.kind === 'text' ? node.raw : textIn(node.children)))
    .join('');

/** What a list property holds now ("dc:subject"). */
function itemsOf(all: readonly Description[], property: string): string[] {
  const items = (nodes: readonly Node[], names: Names): string[] =>
    nodes.flatMap((node) => {
      if (node.kind === 'text') return [];
      const own = namesIn(node, names);
      return isCalled(node.name, 'rdf:li', own)
        ? [plain(textIn(node.children)).trim()]
        : items(node.children, own);
    });
  return all.flatMap(({ element, names }) =>
    element.children.flatMap((child) =>
      child.kind === 'element' &&
      isCalled(child.name, property, namesIn(child, names))
        ? items(child.children, namesIn(child, names))
        : [],
    ),
  );
}

/** Takes a property off, however it is written, with the line it stood on. */
function takeOff(all: readonly Description[], property: string) {
  for (const { element, names } of all) {
    element.attributes = element.attributes.filter(
      ({ name }) => !isCalled(name, property, names),
    );
    element.children = element.children.filter((child, i, now) => {
      if (child.kind === 'text') {
        const next = now[i + 1];
        const goes =
          next?.kind === 'element' &&
          isCalled(next.name, property, namesIn(next, names));
        return !(goes && !child.raw.trim());
      }
      return !isCalled(child.name, property, namesIn(child, names));
    });
  }
}

/** Puts a property in the first description, its space named there when it isn't. */
function putIn([{ element, names }]: readonly Description[], xml: string) {
  for (const [space, uri] of Object.entries(SPACES)) {
    if (!xml.includes(`<${space}:`) || names.get(space) === uri) continue;
    if (element.attributes.some(({ name }) => name === `xmlns:${space}`)) {
      continue;
    }
    const raw = ` xmlns:${space}="${uri}"`;
    element.attributes.push({ name: `xmlns:${space}`, value: uri, raw });
  }
  const last = element.children.at(-1);
  const end =
    last?.kind === 'text' && !last.raw.trim() ? element.children.pop() : null;
  element.children.push({
    kind: 'text',
    raw: `${end?.kind === 'text' ? `${end.raw} ` : ''}${xml}`,
  });
  if (end) element.children.push(end);
}

/** Degrees as XMP writes them: "48,51.504N". */
function degrees(value: number, [plus, minus]: readonly [string, string]) {
  const whole = Math.floor(Math.abs(value));
  const minutes = ((Math.abs(value) - whole) * 60).toFixed(6);
  return `${whole},${minutes}${value < 0 ? minus : plus}`;
}

/** The properties that say one thing, and how it is written. */
const PROPERTIES: readonly {
  of: readonly (keyof Beside)[];
  names: readonly string[];
  /** What they are now; none when it is nothing. */
  say: (beside: Beside) => string[];
}[] = [
  ...(
    [
      ['rating', 'xmp:Rating'],
      ['label', 'xmp:Label'],
      ['title', 'dc:title'],
      ['caption', 'dc:description'],
      ['creator', 'dc:creator'],
      ['copyright', 'dc:rights'],
    ] as const
  ).map(([of, name]) => ({
    of: [of],
    names: [name],
    say: (beside: Beside) => xmpParts({ ...NOTHING, [of]: beside[of] }).words,
  })),
  {
    of: ['taken'],
    names: ['exif:DateTimeOriginal', 'photoshop:DateCreated'],
    say: ({ taken }) =>
      taken
        ? [
            `<exif:DateTimeOriginal>${taken}</exif:DateTimeOriginal>`,
            `<photoshop:DateCreated>${taken}</photoshop:DateCreated>`,
          ]
        : [],
  },
  {
    of: ['place'],
    names: ['exif:GPSLatitude', 'exif:GPSLongitude'],
    say: ({ place }) => {
      const [latitude, longitude] = place?.split(',').map(Number) ?? [];
      return place
        ? [
            `<exif:GPSLatitude>${degrees(latitude, ['N', 'S'])}</exif:GPSLatitude>`,
            `<exif:GPSLongitude>${degrees(longitude, ['E', 'W'])}</exif:GPSLongitude>`,
          ]
        : [];
    },
  },
];

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** What a list is once ours is in it: what we took off goes, what we put on comes, the rest stays. */
function joined(
  there: readonly string[],
  now: readonly string[],
  last: readonly string[],
): string[] {
  const key = (word: string) => word.toLowerCase();
  const ours = new Set(now.map(key));
  const gone = new Set(last.map(key).filter((word) => !ours.has(word)));
  const stays = there.filter((word) => !gone.has(key(word)));
  const has = new Set(stays.map(key));
  return [...stays, ...now.filter((word) => !has.has(key(word)))];
}

/**
 * The `.xmp` with what is said of the photo now. `there`: the file as it
 * is, null for none; `last`: what was written there last, null for never.
 * What isn't said here and never was is left as it is found. Null when
 * there is nothing to change, or the file isn't one we can read: then it
 * stays as it is.
 */
export function besideWith(
  there: string | null,
  now: Beside,
  last: Beside | null,
  at: Date,
): string | null {
  const before = last ?? NOTHING;
  const changed = PROPERTIES.filter(({ of }) =>
    of.some((key) => !same(now[key], before[key])),
  );
  const lists = (
    [
      ['keywords', 'dc:subject'],
      ['paths', 'lr:hierarchicalSubject'],
    ] as const
  ).filter(([key]) => !same(now[key], before[key]));
  if (!changed.length && !lists.length) return null;
  const nodes = parse(there ?? packetOf([]));
  const all = nodes && descriptionsIn(nodes);
  if (!nodes || !all?.length) return null;
  for (const { names, say } of changed) {
    for (const name of names) takeOff(all, name);
    for (const xml of say(now)) putIn(all, xml);
  }
  for (const [key, name] of lists) {
    const items = joined(itemsOf(all, name), now[key], before[key]);
    takeOff(all, name);
    for (const xml of xmpParts({ ...NOTHING, [key]: items }).keywords) {
      putIn(all, xml);
    }
  }
  // Who reads it tells by this that what is said of it is newer.
  takeOff(all, 'xmp:MetadataDate');
  putIn(
    all,
    `<xmp:MetadataDate>${at.toISOString().slice(0, 19)}Z</xmp:MetadataDate>`,
  );
  return written(nodes);
}
