// RSS 2.0 feed builder. Pure functions, no server imports, exported for direct
// unit testing (same convention as src/markdown.ts).

import { renderMarkdown } from "./markdown.ts";

export type FeedPost = {
  id: number;
  title: string | null;
  content: string | null;
  updated_at?: string | null;
  publish_at?: string | null;
  created_at?: string | null;
};

/** Keeps only code points the XML 1.0 `Char` production allows:
 *  `#x9 | #xA | #xD | [#x20-#xD7FF] | [#xE000-#xFFFD] | [#x10000-#x10FFFF]`.
 *  Forbidden characters cannot be escaped, only dropped — and a textarea or a
 *  JSON body happily holds them: one stray \u0007, U+FFFE, or lone surrogate
 *  would make the whole feed unparseable for every reader, so they never reach
 *  the output. Iterating by code point (for…of) is what preserves valid
 *  surrogate pairs (emoji, astral scripts) while still rejecting the lone
 *  surrogates that are illegal in XML. */
export function stripInvalidXmlChars(s: string): string {
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    const allowed =
      cp === 0x9 ||
      cp === 0xa ||
      cp === 0xd ||
      (cp >= 0x20 && cp <= 0xd7ff) ||
      (cp >= 0xe000 && cp <= 0xfffd) ||
      (cp >= 0x10000 && cp <= 0x10ffff);
    if (allowed) out += ch;
  }
  return out;
}

/** Escapes the five XML metacharacters. Escaping (not CDATA) is one code path
 *  for every text node and needs no ]]> handling, since post content is
 *  arbitrary user text. */
export function xmlEscape(s: string): string {
  return stripInvalidXmlChars(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
  );
}

/** RFC-822/1123 date for <pubDate>/<lastBuildDate>, or null when the
 *  timestamp is missing/unparseable (the element is then omitted). */
function rfc822(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toUTCString(); // "Tue, 18 Aug 2026 13:05:00 GMT"
}

/** Builds the full feed document for an already-filtered, already-ordered list
 *  of published posts (newest updated first — the caller's ORDER BY decides). */
export function buildFeed(opts: { origin: string; posts: FeedPost[] }): string {
  const { origin, posts } = opts;

  const items = posts.map((p) => {
    // The description carries the same safe HTML the preview uses. Note the
    // escape chain: renderMarkdown() has already neutralized raw HTML
    // (<script> → &lt;script&gt;), then xmlEscape() re-encodes the ampersand —
    // so the feed source never contains a live tag, and a reader decoding the
    // XML lands back on inert literal text.
    const title = (p.title ?? "").trim() === "" ? "Untitled" : (p.title as string);
    const pubDate = rfc822(p.publish_at ?? p.updated_at ?? p.created_at);
    const lines = [
      "    <item>",
      `      <title>${xmlEscape(title)}</title>`,
      `      <link>${xmlEscape(origin)}/p/${p.id}</link>`,
      `      <guid isPermaLink="false">inkwell:post:${p.id}</guid>`,
    ];
    if (pubDate) lines.push(`      <pubDate>${pubDate}</pubDate>`);
    lines.push(`      <description>${xmlEscape(renderMarkdown(p.content ?? ""))}</description>`);
    lines.push("    </item>");
    return lines.join("\n");
  });

  // Omitted for an empty channel, which keeps the output for "no posts yet"
  // completely deterministic (no clock read).
  const lastBuildDate = posts.length > 0
    ? rfc822(posts[0].updated_at ?? posts[0].publish_at ?? posts[0].created_at)
    : null;

  const head = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    "  <channel>",
    "    <title>inkwell</title>",
    `    <link>${xmlEscape(origin)}/</link>`,
    "    <description>Posts published with inkwell</description>",
  ];
  if (lastBuildDate) head.push(`    <lastBuildDate>${lastBuildDate}</lastBuildDate>`);

  return `${[...head, ...items, "  </channel>", "</rss>"].join("\n")}\n`;
}
