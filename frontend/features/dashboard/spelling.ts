// Prepares a chat message for the fingerspelling avatar. Pure TypeScript (no imports) so it can be
// unit tested without a browser.

export const MAX_SPELLING_LENGTH = 60;

export type Spelling = {
  /** Upper-case letters and single spaces, ready to be spelled; empty when nothing can be played. */
  text: string;
  /** Short explanations of anything that was changed or left out. */
  notes: string[];
  /** Set when nothing can be played. */
  error?: string;
};

/**
 * `unsupported` are letters the avatar has no pose for. With `skipUnsupported` they are left out and
 * reported in `notes`; otherwise a text containing one is refused.
 */
export function prepareSpelling(
  input: string,
  unsupported: readonly string[],
  options: { skipUnsupported?: boolean } = {},
): Spelling {
  const notes: string[] = [];
  const letters = input.toUpperCase().replace(/[^A-Z]+/g, " ").replace(/\s+/g, " ").trim();
  if (!letters) return { text: "", notes, error: "Tidak ada huruf yang dapat dieja." };
  if (/[^A-Za-z\s]/.test(input)) notes.push("Angka dan tanda baca dilewati.");

  const blocked = unsupported.filter((letter) => letters.includes(letter));
  let text = letters;
  if (blocked.length) {
    if (!options.skipUnsupported) {
      return { text: "", notes, error: `Huruf ${blocked.join(", ")} membutuhkan gerakan khusus dan belum tersedia pada model.` };
    }
    text = text.replace(new RegExp(`[${blocked.join("")}]`, "g"), "").replace(/\s+/g, " ").trim();
    notes.push(`Huruf ${blocked.join(", ")} dilewati karena belum ada pose.`);
    if (!text) return { text: "", notes, error: "Semua huruf pada pesan ini belum tersedia pada model." };
  }

  if (text.length > MAX_SPELLING_LENGTH) {
    text = text.slice(0, MAX_SPELLING_LENGTH).trim();
    notes.push(`Hanya ${MAX_SPELLING_LENGTH} karakter pertama yang dieja.`);
  }
  return { text, notes };
}
