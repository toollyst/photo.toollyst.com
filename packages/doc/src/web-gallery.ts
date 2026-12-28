import {
  DEFAULT_EXPORT,
  type ExportSettings,
  filledTemplate,
  type NameFacts,
  normalizeExportSettings,
} from './export-settings';

/*
 * Lightroom's Web module as settings: a gallery of the photos as a site
 * of its own, made of plain files that open anywhere (no server; a script
 * only for the arrow keys and a finger's swipe, all of it works without):
 * a page of thumbnails in a grid (cut to squares, or each its
 * shape), and a page a photo with it large, its caption, and the way to
 * the one before, the one after and back to the grid. Pure: the pages and
 * their style sheet as text, and the export settings each photo's large
 * picture and thumbnail are made with; the editor makes those files and
 * puts everything in one ZIP.
 */

export type WebGallerySettings = {
  title: string;
  /** Under the title. */
  description: string;
  /** `square`: thumbnails cut to squares; `aspect`: each its shape. */
  grid: 'square' | 'aspect';
  /** Thumbnails across, on a wide screen. */
  columns: number;
  /** Long sides, in pixels. */
  thumb: number;
  large: number;
  /** Under each large photo: a template (`filledTemplate`), or none. */
  caption: string;
  background: string;
  text: string;
  font: 'sans' | 'serif';
  quality: number;
  /** The language its own words are in. */
  language: 'en' | 'ko';
  /** A link under each large photo to save it. */
  download: boolean;
};

export const DEFAULT_WEB_GALLERY: WebGallerySettings = {
  title: 'Gallery',
  description: '',
  grid: 'square',
  columns: 4,
  thumb: 480,
  large: 1600,
  caption: '{title}',
  background: '#111111',
  text: '#eeeeee',
  font: 'sans',
  quality: 85,
  language: 'en',
  download: false,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const color = (value: unknown, fallback: string) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : fallback;

const words = (value: unknown, fallback: string) =>
  typeof value === 'string' ? value : fallback;

/**
 * Settings as given (an agent's partial ones) made whole on top of
 * `base`: unknown values fall back, numbers are kept in range.
 */
export function normalizeWebGallerySettings(
  value: unknown,
  base: WebGallerySettings = DEFAULT_WEB_GALLERY,
): WebGallerySettings {
  const given = isObject(value) ? value : {};
  return {
    title: words(given.title, base.title),
    description: words(given.description, base.description),
    grid:
      given.grid === 'square' || given.grid === 'aspect'
        ? given.grid
        : base.grid,
    // Any number of columns (RT-139; was 1–10): Lightroom states no most.
    columns: Math.round(
      num(given.columns, base.columns, 1, Number.POSITIVE_INFINITY),
    ),
    // Any size from a pixel (RT-139; were 64–1200 and 320–4096 px): never
    // past the photo's own (`webGalleryExports` does not enlarge).
    thumb: Math.round(
      num(given.thumb, base.thumb, 1, Number.POSITIVE_INFINITY),
    ),
    large: Math.round(
      num(given.large, base.large, 1, Number.POSITIVE_INFINITY),
    ),
    caption: words(given.caption, base.caption),
    background: color(given.background, base.background),
    text: color(given.text, base.text),
    font:
      given.font === 'sans' || given.font === 'serif' ? given.font : base.font,
    quality: Math.round(num(given.quality, base.quality, 1, 100)),
    language:
      given.language === 'en' || given.language === 'ko'
        ? given.language
        : base.language,
    download:
      typeof given.download === 'boolean' ? given.download : base.download,
  };
}

/** The export settings a gallery's large pictures and thumbnails are made with, named by their place in the gallery (the editor puts them in images/ and thumbs/). */
export function webGalleryExports(settings: WebGallerySettings): {
  large: ExportSettings;
  thumb: ExportSettings;
} {
  const made = (long: number, template: string) =>
    normalizeExportSettings({
      ...DEFAULT_EXPORT,
      format: 'jpeg',
      quality: settings.quality,
      size: { ...DEFAULT_EXPORT.size, fit: 'long', long, enlarge: false },
      // A site shows what the person wrote, never where it was taken.
      metadata: 'copyright',
      naming: { template, start: 1, extension: 'lower' },
    });
  return {
    large: made(settings.large, '{n:3}'),
    thumb: made(settings.thumb, '{n:3}'),
  };
}

/** A photo in a gallery: what its words can say, and its two files (paths in the site, sizes). */
export type GalleryPhoto = {
  facts: NameFacts;
  large: { path: string; width: number; height: number };
  thumb: { path: string; width: number; height: number };
};

/** A file of the site: its path and its text. */
export type GalleryPage = { path: string; text: string };

const html = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const pagePath = (index: number) =>
  `photos/${String(index + 1).padStart(3, '0')}.html`;

/** The site's own words. */
const WORDS = {
  en: { previous: 'Previous', next: 'Next', save: 'Save the photo' },
  ko: { previous: '이전', next: '다음', save: '사진 저장' },
} as const;

/** The arrow keys and a finger's swipe follow the page's own links; Escape goes back to the grid. */
const SCRIPT = `(() => {
  const go = (rel) => {
    const link = document.querySelector('nav a[rel=' + rel + ']');
    if (link) location.href = link.href;
  };
  addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowLeft') go('prev');
    if (event.key === 'ArrowRight') go('next');
    if (event.key === 'Escape') go('up');
  });
  let from = null;
  addEventListener('touchstart', (event) => {
    from = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  addEventListener('touchend', (event) => {
    const to = event.changedTouches[0];
    if (!from || !to || (window.visualViewport?.scale ?? 1) > 1.05) return;
    const across = to.clientX - from.clientX;
    const down = to.clientY - from.clientY;
    if (Math.abs(across) > 48 && Math.abs(across) > 2 * Math.abs(down)) {
      go(across > 0 ? 'prev' : 'next');
    }
  }, { passive: true });
})();
`;

function styleSheet(settings: WebGallerySettings): string {
  const font =
    settings.font === 'serif'
      ? 'Georgia, "Times New Roman", serif'
      : 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  return `*{box-sizing:border-box}
body{margin:0;background:${settings.background};color:${settings.text};font-family:${font};line-height:1.5}
a{color:inherit}
header,main,footer{max-width:1400px;margin:0 auto;padding:24px 16px}
h1{font-size:clamp(1.5rem,4vw,2.5rem);margin:0 0 4px;font-weight:600}
header p{margin:0;opacity:.75;overflow-wrap:anywhere}
.grid{display:grid;grid-template-columns:repeat(${settings.columns},minmax(0,1fr));gap:8px;list-style:none;margin:0;padding:0}
@media (max-width:900px){.grid{grid-template-columns:repeat(${Math.min(3, settings.columns)},minmax(0,1fr))}}
@media (max-width:560px){.grid{grid-template-columns:repeat(${Math.min(2, settings.columns)},minmax(0,1fr))}}
.grid a{display:block}
.grid img{display:block;width:100%;height:auto${settings.grid === 'square' ? ';aspect-ratio:1/1;object-fit:cover' : ''}}
.photo{display:flex;flex-direction:column;align-items:center;gap:12px}
.photo img{display:block;max-width:100%;max-height:80vh;width:auto;height:auto}
.photo p{margin:0;text-align:center;overflow-wrap:anywhere}
.photo{touch-action:pan-y pinch-zoom}
nav{display:flex;justify-content:space-between;gap:16px;max-width:1400px;margin:0 auto;padding:16px}
nav a{text-decoration:none;opacity:.8}
nav a:hover,nav a:focus-visible{opacity:1;text-decoration:underline}
`;
}

/**
 * The gallery's site: `index.html` (the grid), a page a photo
 * (`photos/001.html` …), `style.css` and `gallery.js`. Empty when there are no photos.
 */
export function webGalleryPages(
  settings: WebGallerySettings,
  photos: readonly GalleryPhoto[],
): GalleryPage[] {
  const shown = photos;
  if (!shown.length) return [];
  const title = html(settings.title);
  const said = WORDS[settings.language];
  const head = (name: string, root: string) =>
    `<!doctype html>
<html lang="${settings.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<link rel="stylesheet" href="${root}style.css">
</head>
<body>
`;
  const alt = (photo: GalleryPhoto, index: number) =>
    html(
      photo.facts.info?.title ??
        filledTemplate('{name}', photo.facts, index + 1),
    );
  const grid = shown
    .map(
      (photo, index) =>
        `<li><a href="${pagePath(index)}"><img src="${photo.thumb.path}" width="${photo.thumb.width}" height="${photo.thumb.height}" alt="${alt(photo, index)}" loading="lazy"></a></li>`,
    )
    .join('\n');
  const index: GalleryPage = {
    path: 'index.html',
    text: `${head(title, '')}<header>
<h1>${title}</h1>
${settings.description.trim() ? `<p>${html(settings.description)}</p>\n` : ''}</header>
<main>
<ul class="grid">
${grid}
</ul>
</main>
</body>
</html>
`,
  };
  const pages = shown.map((photo, at): GalleryPage => {
    const caption = settings.caption.trim()
      ? filledTemplate(settings.caption, photo.facts, at + 1).trim()
      : '';
    const link = (to: number, label: string, rel: string) =>
      to >= 0 && to < shown.length
        ? `<a href="../${pagePath(to)}" rel="${rel}">${label}</a>`
        : '<span></span>';
    return {
      path: pagePath(at),
      text: `${head(`${alt(photo, at)} · ${title}`, '../')}<nav>
${link(at - 1, `← ${said.previous}`, 'prev')}
<a href="../index.html" rel="up">${title}</a>
${link(at + 1, `${said.next} →`, 'next')}
</nav>
<main class="photo">
<img src="../${photo.large.path}" width="${photo.large.width}" height="${photo.large.height}" alt="${alt(photo, at)}">
${caption ? `<p>${html(caption)}</p>\n` : ''}${settings.download ? `<p><a href="../${photo.large.path}" download>${said.save}</a></p>\n` : ''}</main>
<script src="../gallery.js"></script>
</body>
</html>
`,
    };
  });
  return [
    index,
    ...pages,
    { path: 'style.css', text: styleSheet(settings) },
    { path: 'gallery.js', text: SCRIPT },
  ];
}
