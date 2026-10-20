/** A font installed on the device. */
export type InstalledFont = {
  /** Its PostScript name, unique on the device: what a text keeps. */
  name: string;
  /** Its name as people read it, e.g. "Avenir Book". */
  fullName: string;
  family: string;
  style: string;
};

/**
 * The fonts installed on the device, as Photoshop and Illustrator list
 * them. A text keeps only a font's name and reads its file from here when
 * it draws, so nothing of the person's font is copied. A device or browser
 * that can't tell has none.
 */
export interface LocalFonts {
  /** The installed fonts, by full name; may ask the person once first. Empty when they say no. */
  list(): Promise<InstalledFont[]>;
  /** An installed font's file by its PostScript name; null when the device has none. */
  read(name: string): Promise<Blob | null>;
}
