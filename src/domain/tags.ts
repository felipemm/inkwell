/** Tags come from an explicit comma-separated column when present, otherwise
 *  from hashtags in the title. Trailing punctuation is stripped. */
export function postTags(
  title: string | null,
  explicit: string | null | undefined,
): string[] {
  const tags = new Set<string>();
  if (typeof explicit === "string" && explicit.trim() !== "") {
    for (const rawTag of explicit.split(",")) {
      const trimmed = rawTag.trim();
      if (trimmed) tags.add(trimmed);
    }
  } else {
    const hashtagMatches = (title ?? "").match(/#([^\s#]+)/g) || [];
    for (const match of hashtagMatches) {
      const tag = match.slice(1).replace(/[.,!?:;'"()\[\]{}]+$/, "").trim();
      if (tag) tags.add(tag);
    }
  }
  return [...tags];
}
