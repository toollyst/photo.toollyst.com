/**
 * The system's printing: what the page shows when it is printed (its print
 * styles) goes to the print dialog on paper of a size, nothing added round
 * it. The person picks the printer there; its own margins are the
 * driver's.
 */
export interface Printer {
  /** `paper`: its size in points (1/72 inch), as it stands. Resolves once the dialog is done; false when it was canceled, where the system tells. */
  print(paper: { width: number; height: number }): Promise<boolean>;
}
