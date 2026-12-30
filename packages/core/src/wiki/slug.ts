/** Lowercase words of any script joined by single hyphens. Pages in a family can't share one. */
export function slugifyTitle(title: string): string {
  return title
    .normalize('NFC')
    .toLowerCase()
    .trim()
    // Marks too: Burmese vowels are marks, not letters.
    .replace(/[^\p{L}\p{M}\p{N}_\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}
