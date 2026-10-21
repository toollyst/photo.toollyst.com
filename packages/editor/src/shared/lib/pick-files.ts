/**
 * Opens the system file picker without needing an input in the page.
 * Resolves with the files picked; none when the person cancels.
 */
export function pickFiles({
  accept,
  multiple,
  folder = false,
}: {
  accept: string;
  multiple: boolean;
  /** A folder is picked: every file in it and its subfolders. */
  folder?: boolean;
}): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    input.accept = accept;
    input.webkitdirectory = folder;
    input.addEventListener('change', () => resolve([...(input.files ?? [])]), {
      once: true,
    });
    input.addEventListener('cancel', () => resolve([]), { once: true });
    input.click();
  });
}
