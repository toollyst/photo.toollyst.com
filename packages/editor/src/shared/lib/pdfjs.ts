import { cdnConfig } from '../config/cdn';

/** What the editor uses of pdf.js: a document's pages, each drawn as SVG. */
export type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string; workerPort: Worker | null };
  getDocument(source: {
    data: Uint8Array;
    /** Fonts keep their data, for the SVG backend to embed. */
    fontExtraProperties: boolean;
    isEvalSupported: boolean;
    /** False: pictures come as pixels, which the SVG backend draws. */
    isOffscreenCanvasSupported: boolean;
  }): { promise: Promise<PdfDocument> };
  SVGGraphics: new (
    commonObjs: unknown,
    objs: unknown,
    forceDataSchema?: boolean,
  ) => {
    embedFonts: boolean;
    getSVG(operators: unknown, viewport: PdfViewport): Promise<SVGElement>;
  };
};

export type PdfViewport = { width: number; height: number };

export type PdfPage = {
  commonObjs: unknown;
  objs: unknown;
  getViewport(options: { scale: number }): PdfViewport;
  getOperatorList(): Promise<unknown>;
  cleanup(): void;
};

export type PdfDocument = {
  numPages: number;
  getPage(number: number): Promise<PdfPage>;
  destroy(): Promise<void>;
};

let library: Promise<PdfJs> | null = null;

/**
 * pdf.js's worker, started from its text: a page that is not on the web
 * (the desktop app's) can't start one from the CDN's address, and pdf.js
 * would fall back to parsing on the page, which it can't do here.
 */
async function workerOf(url: string): Promise<Worker> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`pdf.js's worker: ${response.status}`);
  const source = URL.createObjectURL(
    new Blob([await response.text()], { type: 'text/javascript' }),
  );
  return new Worker(source);
}

/** pdf.js, loaded from the CDN the first time a PDF is opened; it parses in its own worker. */
export function loadPdfJs(): Promise<PdfJs> {
  library ??= Promise.all([
    import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ cdnConfig.pdfjs
        .module
    ),
    workerOf(cdnConfig.pdfjs.worker),
  ]).then(
    ([module, worker]: [{ default?: PdfJs } & Partial<PdfJs>, Worker]) => {
      // The ES module build gives the library as its default export.
      const pdfjs = (module.default ?? module) as PdfJs;
      pdfjs.GlobalWorkerOptions.workerPort = worker;
      return pdfjs;
    },
    (error: unknown) => {
      // Let the next try load it again, e.g. once the connection is back.
      library = null;
      throw error;
    },
  );
  return library;
}
