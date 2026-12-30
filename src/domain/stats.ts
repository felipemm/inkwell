/** words ÷ 200, rounded up to a whole minute, minimum 1. */
export function readingMinutes(wordCount: number): number {
  return Math.max(1, Math.ceil(wordCount / 200));
}
