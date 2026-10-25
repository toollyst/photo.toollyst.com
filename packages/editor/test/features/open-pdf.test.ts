import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Photoshop and Illustrator open every page of a PDF (RT-139; we stopped
 * at 20). pdf.js and the SVG opener are stood in for: a file of 120 pages
 * opens as 120 photos, a page at a time.
 */

const PAGES = 120;
let drawn = 0;
let held = 0;
let most = 0;

vi.mock('../../src/shared/lib/pdfjs', () => ({
  loadPdfJs: async () => ({
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: PAGES,
        getPage: async () => ({
          getViewport: () => ({}),
          getOperatorList: async () => [],
          cleanup: () => {},
          commonObjs: {},
          objs: {},
        }),
        destroy: async () => {},
      }),
    }),
    SVGGraphics: class {
      embedFonts = false;
      async getSVG() {
        drawn += 1;
        held += 1;
        most = Math.max(most, held);
        return `<svg data-page="${drawn}"/>`;
      }
    },
  }),
}));

vi.mock('../../src/features/open-photo/model/open-svg', () => ({
  openSvg: async ({ name }: { name: string }) => {
    held -= 1;
    return { photoId: name, skipped: [] };
  },
  announceSkipped: () => {},
  announceFitted: () => {},
}));

vi.mock('@photo/ui/components/toast', () => ({
  toast: { add: vi.fn(), close: vi.fn() },
}));

const { openPdfFiles } = await import(
  '../../src/features/open-photo/model/open-pdf'
);
const { toast } = await import('@photo/ui/components/toast');

beforeEach(() => {
  drawn = 0;
  held = 0;
  most = 0;
  (globalThis as { XMLSerializer?: unknown }).XMLSerializer = class {
    serializeToString(svg: string) {
      return svg;
    }
  };
});

describe('opening a PDF', () => {
  it('opens every page, a photo each, one page held at a time', async () => {
    const file = new File([new Uint8Array([37, 80, 68, 70])], 'Long.pdf', {
      type: 'application/pdf',
    });
    const ids = await openPdfFiles([file]);
    expect(ids).toHaveLength(PAGES);
    expect(ids[0]).toBe('Long 1');
    expect(ids.at(-1)).toBe(`Long ${PAGES}`);
    expect(most).toBe(1);
    // Nothing says some pages were left out: none were.
    expect(toast.add).not.toHaveBeenCalled();
  });
});
