/*
 * A small XML reader for SVG files: elements, attributes and text, with
 * comments, processing instructions, the doctype and CDATA handled. Enough
 * for what drawing programs write, with no DOM, so it runs on any thread
 * and in tests.
 */

export type XmlElement = {
  /** The element's name without a namespace prefix: `svg:path` is `path`. */
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
};

type XmlNode = XmlElement | string;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Text with its character and entity references written out. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, ref: string) => {
    if (ref[0] === '#') {
      const code =
        ref[1] === 'x' || ref[1] === 'X'
          ? Number.parseInt(ref.slice(2), 16)
          : Number.parseInt(ref.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return ENTITIES[ref] ?? whole;
  });
}

const localName = (name: string) => name.slice(name.indexOf(':') + 1);

/**
 * The root element of an XML document. Throws when the text is not
 * well-formed enough to read.
 */
export function parseXml(text: string): XmlElement {
  const root: XmlElement = { name: '#document', attrs: {}, children: [] };
  const stack: XmlElement[] = [root];
  let at = 0;
  const fail = (why: string): never => {
    throw new Error(`Not a readable SVG file: ${why}.`);
  };
  while (at < text.length) {
    const open = text.indexOf('<', at);
    if (open < 0) {
      stack[stack.length - 1].children.push(decodeEntities(text.slice(at)));
      break;
    }
    if (open > at) {
      stack[stack.length - 1].children.push(
        decodeEntities(text.slice(at, open)),
      );
    }
    if (text.startsWith('<!--', open)) {
      const end = text.indexOf('-->', open + 4);
      if (end < 0) fail('a comment is not closed');
      at = end + 3;
    } else if (text.startsWith('<![CDATA[', open)) {
      const end = text.indexOf(']]>', open + 9);
      if (end < 0) fail('a CDATA section is not closed');
      stack[stack.length - 1].children.push(text.slice(open + 9, end));
      at = end + 3;
    } else if (text.startsWith('<?', open)) {
      const end = text.indexOf('?>', open + 2);
      if (end < 0) fail('a processing instruction is not closed');
      at = end + 2;
    } else if (text.startsWith('<!', open)) {
      // A doctype, perhaps with an internal subset in brackets.
      let depth = 0;
      let end = open + 2;
      for (; end < text.length; end++) {
        const char = text[end];
        if (char === '[') depth++;
        else if (char === ']') depth--;
        else if (char === '>' && depth <= 0) break;
      }
      at = end + 1;
    } else if (text[open + 1] === '/') {
      const end = text.indexOf('>', open);
      if (end < 0) fail('a closing tag is not finished');
      const name = localName(text.slice(open + 2, end).trim());
      const current = stack.pop();
      if (!current || current === root || current.name !== name) {
        fail(`</${name}> closes nothing open`);
      }
      at = end + 1;
    } else {
      const tag = /^<([^\s/>]+)/.exec(text.slice(open, open + 200));
      if (!tag) fail('a tag has no name');
      const element: XmlElement = {
        name: localName((tag as RegExpExecArray)[1]),
        attrs: {},
        children: [],
      };
      let cursor = open + (tag as RegExpExecArray)[0].length;
      const attr = /\s*([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')|\s*(\/?>)/y;
      for (;;) {
        attr.lastIndex = cursor;
        const match = attr.exec(text);
        if (!match) fail(`the <${element.name}> tag is not finished`);
        const found = match as RegExpExecArray;
        cursor = attr.lastIndex;
        if (found[5]) {
          stack[stack.length - 1].children.push(element);
          if (found[5] === '>') stack.push(element);
          break;
        }
        element.attrs[found[1]] = decodeEntities(found[3] ?? found[4] ?? '');
      }
      at = cursor;
    }
  }
  if (stack.length > 1) fail(`<${stack[stack.length - 1].name}> is not closed`);
  const top = root.children.find(
    (child): child is XmlElement => typeof child !== 'string',
  );
  if (!top) fail('there is no element in it');
  return top as XmlElement;
}

const escaped = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * The element written as XML again, its children too; `more` adds
 * attributes an element is to have (its style from a style sheet).
 */
export function xmlText(
  element: XmlElement,
  more: (each: XmlElement) => Record<string, string> = () => ({}),
): string {
  const attrs = { ...element.attrs, ...more(element) };
  const head = [
    element.name,
    ...Object.entries(attrs).map(
      ([key, value]) => `${key}="${escaped(value)}"`,
    ),
  ].join(' ');
  if (!element.children.length) return `<${head}/>`;
  const inside = element.children
    .map((child) =>
      typeof child === 'string' ? escaped(child) : xmlText(child, more),
    )
    .join('');
  return `<${head}>${inside}</${element.name}>`;
}

/** The element's text, its children's included, as one string. */
export function textOf(element: XmlElement): string {
  return element.children
    .map((child) => (typeof child === 'string' ? child : textOf(child)))
    .join('');
}
