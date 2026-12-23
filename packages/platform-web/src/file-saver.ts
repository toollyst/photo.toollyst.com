import type { Clipboard, FileSaver } from '@photo/platform';

/** Downloads through a link; shares through the system share sheet where there is one. */
export function createWebFileSaver(): FileSaver {
  return {
    async save(data, fileName) {
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      // Give the browser a moment to start the download before letting go.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return true;
    },
    canShare(files) {
      try {
        return (
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files })
        );
      } catch {
        return false;
      }
    },
    share(files) {
      return navigator.share({ files });
    },
  };
}

export function createWebClipboard(): Clipboard {
  return {
    writeText: (text) => navigator.clipboard.writeText(text),
    writeImage: (png) =>
      navigator.clipboard.write([new ClipboardItem({ [png.type]: png })]),
  };
}
