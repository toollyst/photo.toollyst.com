import type { PrintSettings } from '@photo/doc';

import {
  eachPage,
  type MakeHow,
  printLayout,
} from '../../../features/print-photos';
import { printer } from '../../../shared/platform';

/** On the paper a JPEG's marks aren't seen past this. */
const QUALITY = 95;

/**
 * Prints the photos on the system's printer: each page a picture as large
 * as the paper, nothing round it, handed to the print dialog as what the
 * page shows when it is printed. False when the person canceled it.
 */
export async function printOnPaper(
  photoIds: readonly string[],
  settings: PrintSettings,
  how: MakeHow,
): Promise<boolean> {
  const device = printer();
  if (!device) throw new Error('This device can’t print.');
  const { pages, photos } = await printLayout(photoIds, {
    ...settings,
    quality: Math.max(QUALITY, settings.quality),
  });
  const [{ points }] = pages;
  const holder = document.createElement('div');
  holder.dataset.printPages = '';
  const style = document.createElement('style');
  // Whole points: a page a hair past the paper would go on to another.
  const width = `${points.width.toFixed(2)}pt`;
  const height = `${points.height.toFixed(2)}pt`;
  style.textContent = `
[data-print-pages]{display:none}
@page{size:${width} ${height};margin:0}
@media print{
html,body{margin:0!important;padding:0!important;height:auto!important;overflow:visible!important;background:none!important}
body>*:not([data-print-pages]){display:none!important}
[data-print-pages]{display:block!important}
[data-print-pages] img{display:block;width:${width};height:calc(${height} - 0.5px);break-after:page;break-inside:avoid;object-fit:fill}
[data-print-pages] img:last-child{break-after:auto}
}`;
  const urls: string[] = [];
  try {
    await eachPage(pages, photos, how, (jpeg) => {
      const url = URL.createObjectURL(jpeg);
      urls.push(url);
      const image = document.createElement('img');
      image.alt = '';
      image.src = url;
      holder.append(image);
    });
    document.head.append(style);
    document.body.append(holder);
    // Read before the dialog takes the page as it is.
    for (const image of holder.querySelectorAll('img')) await image.decode();
    how.signal?.throwIfAborted();
    return await device.print(points);
  } finally {
    holder.remove();
    style.remove();
    for (const url of urls) URL.revokeObjectURL(url);
  }
}
